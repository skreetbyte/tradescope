import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { streamCommandSchema, type StreamChannel, type StreamEnvelope, type StreamSnapshot } from "@tradescope/contracts";
import type { IncomingMessage } from "node:http";
import type { Server, WebSocket } from "ws";
import { requestToken, tokenMatches } from "./auth.js";
import { MarketService } from "./market.service.js";
import type { MarketEvent } from "./market-engine.js";

interface ClientState {
  channels: Set<StreamChannel>;
  alive: boolean;
}

const ALL_CHANNELS: StreamChannel[] = ["quote", "candle1m", "health"];

@Injectable()
@WebSocketGateway({ path: "/v1/stream", maxPayload: 4_096 })
export class StreamGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  private readonly logger = new Logger(StreamGateway.name);
  private readonly clients = new Map<WebSocket, ClientState>();
  private readonly seq = { value: 0 };
  private unsubscribe: (() => void) | null = null;
  private heartbeat: NodeJS.Timeout | null = null;

  @WebSocketServer()
  private server!: Server;

  constructor(private readonly market: MarketService) {}

  afterInit(): void {
    this.unsubscribe = this.market.subscribe((event) => this.broadcast(event));
    this.heartbeat = setInterval(() => this.checkClients(), 15_000);
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const client of this.clients.keys()) client.terminate();
    this.clients.clear();
  }

  handleConnection(client: WebSocket, request?: IncomingMessage): void {
    const expected = (process.env.API_TOKEN ?? "").trim();
    if (expected && !tokenMatches(requestToken(request), expected)) {
      client.close(1008, "Unauthorized");
      return;
    }

    const state: ClientState = {
      channels: new Set(ALL_CHANNELS),
      alive: true,
    };
    this.clients.set(client, state);

    client.on("pong", () => {
      state.alive = true;
    });
    client.on("close", () => {
      this.clients.delete(client);
    });
    client.on("error", (error) => {
      this.logger.warn(`WebSocket client error: ${error.message}`);
    });
    client.on("message", (raw) => {
      this.handleMessage(client, state, raw.toString());
    });

    this.send(client, "snapshot", this.snapshot());
  }

  handleDisconnect(client: WebSocket): void {
    this.clients.delete(client);
  }

  private handleMessage(
    client: WebSocket,
    state: ClientState,
    raw: string,
  ): void {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      this.sendError(client, "INVALID_JSON", "Message must be valid JSON");
      return;
    }

    const parsed = streamCommandSchema.safeParse(parsedJson);
    if (!parsed.success) {
      this.sendError(client, "INVALID_COMMAND", parsed.error.message);
      return;
    }

    for (const symbol of parsed.data.symbols) {
      if (symbol !== "XAUUSD") {
        this.sendError(
          client,
          "UNSUPPORTED_SYMBOL",
          `Phase 1 supports XAUUSD only (received ${symbol})`,
        );
        return;
      }
    }

    state.channels = new Set(parsed.data.channels ?? ALL_CHANNELS);
    this.send(client, "snapshot", this.snapshot());
  }

  private checkClients(): void {
    for (const [client, state] of this.clients) {
      if (!state.alive) {
        client.terminate();
        this.clients.delete(client);
        continue;
      }
      state.alive = false;
      client.ping();
      this.send(client, "heartbeat", { at: new Date().toISOString() });
    }
  }

  private broadcast(event: MarketEvent): void {
    for (const [client, state] of this.clients) {
      if (event.type === "quote" && !state.channels.has("quote")) continue;
      if (event.type === "candle" && !state.channels.has("candle1m")) continue;
      if (event.type === "health" && !state.channels.has("health")) continue;
      this.send(client, event.type, event.data);
    }
  }

  private snapshot(): StreamSnapshot {
    const snapshot = this.market.getSnapshot();
    return {
      quote: snapshot.quote,
      candles: snapshot.candles,
      health: snapshot.health,
    };
  }

  private send(
    client: WebSocket,
    type: StreamEnvelope["type"],
    data: unknown,
  ): void {
    if (client.readyState !== client.OPEN) return;
    this.seq.value += 1;
    const envelope: StreamEnvelope = {
      v: 1,
      type,
      seq: this.seq.value,
      feedEpoch: this.market.getFeedEpoch(),
      sentAt: new Date().toISOString(),
      data,
    };
    try {
      client.send(JSON.stringify(envelope));
    } catch (error) {
      this.logger.warn(
        `Failed to send WebSocket message: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private sendError(client: WebSocket, code: string, detail: string): void {
    this.send(client, "error", { code, detail });
  }
}
