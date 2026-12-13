import { Module } from "@nestjs/common";
import { MARKET_CONFIG, loadConfig } from "./config.js";
import { DbService } from "./db.service.js";
import { MarketController } from "./market.controller.js";
import { MarketService } from "./market.service.js";
import { StreamGateway } from "./stream.gateway.js";

@Module({
  controllers: [MarketController],
  providers: [
    DbService,
    MarketService,
    StreamGateway,
    {
      provide: MARKET_CONFIG,
      useFactory: () => loadConfig(),
    },
  ],
})
export class AppModule {}
