const RUNTIME = String.raw`
(function () {
  var container = document.getElementById("chart");
  var chart = LightweightCharts.createChart(container, {
    autoSize: true,
    layout: {
      background: { type: "solid", color: "#0B0E11" },
      textColor: "#8A94A6",
      fontSize: 11,
      attributionLogo: false
    },
    grid: {
      vertLines: { color: "#151B23" },
      horzLines: { color: "#151B23" }
    },
    rightPriceScale: {
      borderColor: "#232A33",
      scaleMargins: { top: 0.12, bottom: 0.12 }
    },
    timeScale: {
      borderColor: "#232A33",
      timeVisible: true,
      secondsVisible: false,
      tickMarkFormatter: function (time) {
        var date = typeof time === "number" ? new Date(time * 1000) : null;
        if (!date) return "";
        var myt = new Date(date.getTime() + 8 * 60 * 60 * 1000);
        return String(myt.getUTCHours()).padStart(2, "0") + ":" +
          String(myt.getUTCMinutes()).padStart(2, "0");
      }
    },
    localization: {
      timeFormatter: function (time) {
        var date = typeof time === "number" ? new Date(time * 1000) : null;
        if (!date) return "";
        var myt = new Date(date.getTime() + 8 * 60 * 60 * 1000);
        var day = String(myt.getUTCDate()).padStart(2, "0");
        var month = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][myt.getUTCMonth()];
        return day + " " + month + " " +
          String(myt.getUTCHours()).padStart(2, "0") + ":" +
          String(myt.getUTCMinutes()).padStart(2, "0") + " MYT";
      },
      priceFormatter: function (price) {
        return Number(price).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        });
      }
    },
    crosshair: {
      mode: LightweightCharts.CrosshairMode.Normal,
      vertLine: { color: "#3A4553", labelBackgroundColor: "#2A323D" },
      horzLine: { color: "#3A4553", labelBackgroundColor: "#2A323D" }
    },
    handleScroll: { mouseWheel: true, pressedMouseMove: true },
    handleScale: { mouseWheel: true, pinch: true }
  });

  var series = chart.addSeries(LightweightCharts.CandlestickSeries, {
    upColor: "#22C55E",
    downColor: "#EF4444",
    borderVisible: false,
    wickUpColor: "#22C55E",
    wickDownColor: "#EF4444",
    priceFormat: { type: "price", precision: 2, minMove: 0.01 }
  });

  window.TradeScope = {
    setData: function (data) {
      try {
        series.setData(data || []);
      } catch (error) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(
            JSON.stringify({ type: "error", detail: String(error) })
          );
        }
      }
    }
  };

  if (window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: "ready" }));
  }
})();
`;

export function buildChartHtml(librarySource: string): string {
  return [
    "<!DOCTYPE html><html><head>",
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />',
    "<style>",
    "html,body{margin:0;padding:0;background:#0B0E11;height:100%;overflow:hidden;}",
    "#chart{position:absolute;inset:0;}",
    "</style>",
    "</head><body><div id=\"chart\"></div>",
    "<script>",
    librarySource,
    "</script>",
    "<script>",
    RUNTIME,
    "</script>",
    "</body></html>",
  ].join("");
}
