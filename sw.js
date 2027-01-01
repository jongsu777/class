/* class.jskim.kr Service Worker — 2027-01-02 (PWA 홈 화면 앱 설치)
 * 전략: 같은 출처(사이트) 요청은 Network-First — 항상 최신 index.html/에셋을 받고, 성공한 응답만 캐시에 갱신.
 *       Supabase API / Zoom / 그 밖의 외부 도메인 요청은 절대 캐시하지 않고 bypass (respondWith 자체를 하지 않음).
 *       오프라인일 때만 캐시 fallback + 최소 오프라인 안내.
 */
var SW_VERSION = "v2";
var CACHE_PREFIX = "class-pwa-";
var CACHE_NAME = CACHE_PREFIX + SW_VERSION;

// install 시 미리 받아 두는 핵심 파일 (오프라인 fallback 용)
var CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/brand-icon.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/icon-maskable-512.png",
  "./assets/apple-touch-icon.png",
  "./assets/hero-classroom.webp",
  "./assets/empty-classes.webp",
  "./assets/nav-banner.webp",
  "./assets/calendar-header.webp",
  "./assets/calendar-watermark.webp",
  "./assets/icon-tab-classroom.png",
  "./assets/icon-tab-availability.png",
  "./assets/icon-tab-monitor.png",
  "./assets/icon-tab-admin.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(CORE_ASSETS.map(function (url) {
        return fetch(new Request(url, { cache: "reload" }))
          .then(function (res) { if (res && res.ok) return cache.put(url, res); })
          .catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE_NAME;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// 절대 캐시하지 않는 요청: 외부 도메인(Supabase · Zoom 등) · API 경로 · 서비스워커 스크립트 자신
function isBypass(url) {
  if (url.origin !== self.location.origin) return true;
  if (/^\/(rest|auth|functions|storage|realtime)\//.test(url.pathname)) return true;
  if (url.pathname === "/sw.js" || url.pathname === "/sw.js/") return true;
  return false;
}

function offlineFallback(text) {
  return new Response(
    "<!doctype html><html lang=\"ko\"><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
    "<title>오프라인 · Class 보드</title></head>" +
    "<body style=\"font-family:system-ui,sans-serif;background:#FAF4E9;color:#46382C;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center\">" +
    "<div><div style=\"font-size:40px\">📶</div><h1 style=\"font-size:18px\">오프라인 상태입니다</h1>" +
    "<p style=\"font-size:13px;color:#7A6857\">" + (text || "인터넷에 연결되면 자동으로 다시 불러옵니다.") + "</p></div></body></html>",
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;               // 쓰기(POST/PATCH 등)는 그대로 통과
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (isBypass(url)) return;                      // Supabase · Zoom · 외부 도메인은 캐시하지 않음

  event.respondWith(
    fetch(req, { cache: "no-store" })             // Network-First · HTTP 캐시도 건너뛰어 항상 최신 배포 반영
      .then(function (res) {
        if (res && res.ok && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            try { cache.put(req, copy); } catch (e) {}
          }).catch(function () {});
        }
        return res;
      })
      .catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          if (hit) return hit;
          if (req.mode === "navigate") {
            return caches.match("./index.html").then(function (h) { return h || offlineFallback(); });
          }
          return offlineFallback("이 파일은 아직 오프라인으로 받아 두지 않았습니다. 연결되면 다시 시도해 주세요.");
        });
      })
  );
});
