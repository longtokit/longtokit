"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { readJson } from "@/lib/read-json";
import { RefreshCw } from "lucide-react";
import { Badge, Page, PageHead } from "@/components/ui";
import { useI18n } from "@/components/i18n";

type Status = "ok" | "warn" | "missing" | "error";
type Check = { id: string; label: string; status: Status; detail: string; env?: string[]; fix?: string; ms?: number };
type Feature = { id: string; label: string; needs: string[]; optional?: string[]; status: Status };
type Readiness = { checkedAt: number; host: "vercel" | "local" | "server"; checks: Check[]; features: Feature[]; score: { ready: number; total: number } };

const KIND: Record<Status, "ok" | "warn" | "mute" | "bad"> = { ok: "ok", warn: "warn", missing: "mute", error: "bad" };

/** Where each env var is obtained; shown next to the copy-paste block. */
const WHERE: Record<string, string> = {
  COINGECKO_API_KEY: "coingecko.com/en/api",
  COINGECKO_PLAN: "demo | pro",
  COINMARKETCAP_API_KEY: "optional backup: pro.coinmarketcap.com",
  ADMIN_WALLETS: "your Phantom address (opens /admin)",
  HELIUS_API_KEY: "helius.dev (free plan)",
  SOLANA_RPC_URL: "any Solana mainnet RPC URL",
  JUPITER_API_KEY: "portal.jup.ag (free)",
  UPSTASH_REDIS_REST_URL: "console.upstash.com → Redis → REST API",
  UPSTASH_REDIS_REST_TOKEN: "console.upstash.com → Redis → REST API",
  SESSION_SECRET: "openssl rand -hex 32 (or npm run deploy:env)",
  CRON_SECRET: "openssl rand -hex 32 (or npm run deploy:env)",
  TELEGRAM_BOT_TOKEN: "@BotFather → /newbot",
  TELEGRAM_WEBHOOK_SECRET: "openssl rand -hex 24 (or npm run deploy:env)",
  NEXT_PUBLIC_SITE_URL: "https://your-domain",
  X402_SOLANA_MAINNET_PAY_TO: "your Solana wallet address (receives USDC)",
  CDP_API_KEY_ID: "portal.cdp.coinbase.com → API keys",
  CDP_API_KEY_SECRET: "portal.cdp.coinbase.com → API keys",
  X402_MAINNET_FACILITATOR: "optional: another x402 facilitator URL",
};

export function SolanaSetup({ tabs }: { tabs: ReactNode }) {
  const { L } = useI18n();
  const [r, setR] = useState<Readiness | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (fresh = false) => {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(`/api/setup/solana${fresh ? "?fresh=1" : ""}`, { cache: "no-store" });
      const j = await readJson<any>(res);
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setR(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const label: Record<Status, string> = {
    ok: L({ en: "Ready", vi: "Sẵn sàng" }),
    warn: L({ en: "Works, can improve", vi: "Chạy được, nên nâng cấp" }),
    missing: L({ en: "Not set", vi: "Chưa cấu hình" }),
    error: L({ en: "Error", vi: "Lỗi" }),
  };
  const byId = Object.fromEntries((r?.checks ?? []).map((c) => [c.id, c]));
  // only settings to ADD: never suggest wallet keys (the "keys" check asks to remove them) or optional overrides
  const todo = (r?.checks ?? []).filter((c) => c.status !== "ok" && c.env?.length && c.id !== "keys" && c.id !== "rugcheck");
  const envBlock = [...new Set(todo.flatMap((c) => c.env ?? []))];

  return (
    <Page>
      <PageHead
        eyebrow={L({ en: "Setup · Solana Mainnet", vi: "Cài đặt · Solana Mainnet" })}
        title={L({ en: "Run every Solana feature on mainnet", vi: "Chạy mọi tính năng Solana trên mainnet" })}
        sub={L({
          en: "Solana needs no contract deploy: token checks read mainnet data directly. What it needs is a few service keys on the server. This page tests each one live and tells you exactly what is missing. Secrets are never shown.",
          vi: "Solana không cần deploy hợp đồng: phép kiểm tra token đọc thẳng dữ liệu mainnet. Thứ cần là vài khoá dịch vụ trên server. Trang này kiểm tra trực tiếp từng mục và chỉ rõ còn thiếu gì. Không bao giờ hiển thị giá trị bí mật.",
        })}
        action={
          r ? (
            <Badge kind={r.score.ready === r.score.total ? "ok" : r.score.ready ? "warn" : "mute"}>
              {r.score.ready}/{r.score.total} {L({ en: "features fully ready", vi: "tính năng sẵn sàng" })}
            </Badge>
          ) : undefined
        }
      />
      {tabs}

      {err && <div className="alert bad mt">{err}</div>}
      {!r && !err && <div className="card mt muted">{L({ en: "Testing CoinGecko, Solana RPC, Jupiter, RugCheck, storage, Telegram, cron and x402…", vi: "Đang kiểm tra CoinGecko, Solana RPC, Jupiter, RugCheck, lưu trữ, Telegram, cron và x402…" })}</div>}

      {r && (
        <>
          <div className="card mt">
            <div className="row between" style={{ flexWrap: "wrap", gap: 8 }}>
              <h3 style={{ margin: 0 }}>{L({ en: "Features on Solana Mainnet", vi: "Tính năng trên Solana Mainnet" })}</h3>
              <button className="btn outline sm" disabled={busy} onClick={() => load(true)}>
                <RefreshCw size={14} /> {busy ? L({ en: "Checking…", vi: "Đang kiểm tra…" }) : L({ en: "Check again", vi: "Kiểm tra lại" })}
              </button>
            </div>
            <table className="table mt setup-table">
              <tbody>
                {r.features.map((f) => (
                  <tr key={f.id}>
                    <td style={{ width: "46%" }}><b>{f.label}</b></td>
                    <td>
                      <div className="chips">
                        {f.needs.map((n) => (
                          <a key={n} href={`#chk-${n}`} className={`need ${byId[n]?.status ?? ""}`}>{byId[n]?.label.split(" (")[0] ?? n}</a>
                        ))}
                        {(f.optional ?? []).map((n) => (
                          <a key={n} href={`#chk-${n}`} className={`need opt ${byId[n]?.status ?? ""}`} title={L({ en: "optional", vi: "tuỳ chọn" })}>+ {byId[n]?.label.split(" (")[0] ?? n}</a>
                        ))}
                      </div>
                    </td>
                    <td style={{ textAlign: "right" }}><Badge kind={KIND[f.status]}>{label[f.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted" style={{ fontSize: 12.5, margin: "10px 0 0" }}>
              {L({ en: "Checked", vi: "Kiểm tra lúc" })} {new Date(r.checkedAt).toLocaleTimeString()} · {r.host === "vercel" ? "Vercel" : r.host === "local" ? L({ en: "local dev", vi: "máy local" }) : "server"} · {L({ en: "results are shared for 60 s", vi: "kết quả dùng chung trong 60 giây" })}
            </p>
          </div>

          <div className="card mt">
            <h3>{L({ en: "Checks", vi: "Các mục kiểm tra" })}</h3>
            <div className="checklist mt">
              {r.checks.map((c) => (
                <div key={c.id} id={`chk-${c.id}`} className={`check-row ${c.status}`}>
                  <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
                    <b>{c.label}</b>
                    <span className="row" style={{ gap: 8 }}>
                      {c.ms !== undefined && <span className="muted mono" style={{ fontSize: 12 }}>{c.ms} ms</span>}
                      <Badge kind={KIND[c.status]}>{label[c.status]}</Badge>
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 13.5, marginTop: 4, wordBreak: "break-word" }}>{c.detail}</div>
                  {c.status !== "ok" && c.fix && <div style={{ fontSize: 13.5, marginTop: 6 }}>→ {c.fix}</div>}
                  {c.status !== "ok" && c.env && c.env.length > 0 && (
                    <div className="chips" style={{ marginTop: 6 }}>
                      {c.env.map((e) => <code key={e} className="need env">{e}</code>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="grid g2 mt setup-bottom">
            <div className="card">
              <h3>{L({ en: "Add to .env (server)", vi: "Thêm vào .env (server)" })}</h3>
              {envBlock.length ? (
                <>
                  <pre className="code">{envBlock.map((k) => `# ${WHERE[k] ?? k}\n${k}=`).join("\n")}</pre>
                  <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
                    {L({ en: "Then: npm run deploy:env (pushes them to Vercel and generates SESSION_SECRET / CRON_SECRET / TELEGRAM_WEBHOOK_SECRET) → npm run deploy → npm run telegram:webhook.", vi: "Sau đó: npm run deploy:env (đẩy lên Vercel và tự tạo SESSION_SECRET / CRON_SECRET / TELEGRAM_WEBHOOK_SECRET) → npm run deploy → npm run telegram:webhook." })}
                  </p>
                </>
              ) : (
                <p style={{ marginBottom: 0 }}>{L({ en: "Nothing missing. 🎉", vi: "Không thiếu gì. 🎉" })}</p>
              )}
            </div>
            <div className="card">
              <h3>{L({ en: "Order that works", vi: "Thứ tự nên làm" })}</h3>
              <ol className="steps-ol">
                <li>{L({ en: "CoinGecko key + Helius (or own) RPC: live token checks and Rug Radar.", vi: "Khoá CoinGecko + RPC Helius (hoặc riêng): kiểm tra token và Rug Radar dữ liệu thật." })}</li>
                <li>{L({ en: "Jupiter key: second opinion and safe swap quotes.", vi: "Khoá Jupiter: ý kiến thứ hai và báo giá swap an toàn." })}</li>
                <li>{L({ en: "Upstash Redis + SESSION_SECRET: Phantom sign-in and watchlists that survive deploys.", vi: "Upstash Redis + SESSION_SECRET: đăng nhập Phantom và watchlist không mất sau deploy." })}</li>
                <li>{L({ en: "Telegram bot + CRON_SECRET + an hourly cron: alerts and the accuracy tracker.", vi: "Bot Telegram + CRON_SECRET + cron mỗi giờ: cảnh báo và đo độ chính xác." })}</li>
                <li>{L({ en: "Receiving wallet + CDP key: the paid API in real USDC (Agent API → Solana Mainnet).", vi: "Ví nhận + khoá CDP: API trả phí bằng USDC thật (Agent API → Solana Mainnet)." })}</li>
              </ol>
              <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>{L({ en: "Full guide: docs/setup-solana-mainnet in the repo.", vi: "Hướng dẫn đầy đủ: docs/setup-solana-mainnet trong repo." })}</p>
            </div>
          </div>
        </>
      )}
    </Page>
  );
}
