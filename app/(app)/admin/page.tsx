"use client";
// Admin settings: which provider the market data comes from.
import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Wallet } from "lucide-react";
import { Badge, Page, PageHead } from "@/components/ui";
import { useI18n } from "@/components/i18n";
import { shortSol, useSolanaSession } from "@/components/solana-auth";
import { readJson } from "@/lib/read-json";

type Source = "coingecko" | "coinmarketcap";
type Mode = "auto" | Source;
type Status = {
  mode: Mode;
  active: Source;
  changedAt: number | null;
  down: { kind: "quota" | "rate"; until: number; message: string } | null;
  keys: Record<Source, boolean>;
  usage: { limit: number | null; used: number | null; left: number | null; resetAt: string | null; error?: string } | null;
};
const NAME: Record<Source, string> = { coingecko: "CoinGecko", coinmarketcap: "CoinMarketCap" };

export default function AdminPage() {
  const { L, lang } = useI18n();
  const s = useSolanaSession();
  const [d, setD] = useState<Status | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const send = useCallback(async (body?: object) => {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/admin/data-source", body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
      const j = await readJson<any>(r);
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setD(j);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    setD(null);
    setErr("");
    if (s.address) send();
  }, [s.address, send]);

  const when = (t: number | string) => new Date(t).toLocaleString(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "short", timeStyle: "short" });
  const options: { mode: Mode; title: string; text: string; missing?: string }[] = [
    {
      mode: "auto",
      title: L({ en: "Automatic", vi: "Tự động" }),
      text: L({ en: "CoinGecko first. When its calls run out, CoinMarketCap takes over, and CoinGecko is tried again later.", vi: "Ưu tiên CoinGecko. Khi hết lượt gọi thì chuyển sang CoinMarketCap, sau đó tự thử lại CoinGecko." }),
      missing: d && !d.keys.coinmarketcap ? L({ en: "No CoinMarketCap key yet, so there is nothing to switch to.", vi: "Chưa có khoá CoinMarketCap nên chưa có nguồn để chuyển sang." }) : undefined,
    },
    {
      mode: "coingecko",
      title: L({ en: "CoinGecko only", vi: "Chỉ CoinGecko" }),
      text: L({ en: "Never switches. Live data stops when the calls run out.", vi: "Không bao giờ chuyển. Hết lượt gọi thì ngừng có dữ liệu mới." }),
      missing: d && !d.keys.coingecko ? "COINGECKO_API_KEY" : undefined,
    },
    {
      mode: "coinmarketcap",
      title: L({ en: "CoinMarketCap only", vi: "Chỉ CoinMarketCap" }),
      text: L({ en: "No GT Score, no Chainlink price cross-check, no oracle reports or airdrop lists.", vi: "Không có GT Score, không đối chiếu giá với Chainlink, không tạo được báo cáo oracle và danh sách airdrop." }),
      missing: d && !d.keys.coinmarketcap ? "COINMARKETCAP_API_KEY" : undefined,
    },
  ];
  const u = d?.usage;

  return (
    <Page>
      <PageHead
        eyebrow={L({ en: "Admin", vi: "Quản trị" })}
        title={L({ en: "Market data source", vi: "Nguồn dữ liệu thị trường" })}
        sub={L({ en: "Choose where prices, liquidity and new tokens come from. Changes reach every server within about 20 seconds.", vi: "Chọn nơi lấy giá, thanh khoản và token mới. Thay đổi có hiệu lực trên mọi máy chủ sau khoảng 20 giây." })}
        action={d ? <Badge kind="ok">{L({ en: "In use", vi: "Đang dùng" })}: {NAME[d.active]}</Badge> : undefined}
      />
      {!s.address ? (
        <div className="card mt">
          <p style={{ marginTop: 0 }}>{L({ en: "Sign in with an admin wallet to change this setting.", vi: "Đăng nhập bằng ví quản trị để thay đổi cài đặt này." })}</p>
          <button className="btn" onClick={s.signIn} disabled={s.busy}><Wallet size={15} /> {L({ en: "Sign in with Phantom", vi: "Đăng nhập bằng Phantom" })}</button>
          {s.error && <div className="alert bad mt">{s.error}</div>}
        </div>
      ) : (
        <>
          {err && (
            <div className="alert bad mt">
              {err} {!d && <>{L({ en: "Signed in as", vi: "Đang đăng nhập" })} <code title={s.address}>{shortSol(s.address)}</code>. {L({ en: "Add the full address to ADMIN_WALLETS on the server and redeploy.", vi: "Thêm địa chỉ đầy đủ vào ADMIN_WALLETS trên server rồi deploy lại." })}</>}
            </div>
          )}
          {!d && !err && <div className="card mt muted">{L({ en: "Loading…", vi: "Đang tải…" })}</div>}
          {d && (
            <>
              {d.down && (
                <div className="alert warn mt">
                  {d.down.kind === "quota" ? L({ en: "CoinGecko credits are used up.", vi: "CoinGecko đã hết hạn mức." }) : L({ en: "CoinGecko is refusing calls (rate limit).", vi: "CoinGecko đang từ chối vì gọi quá nhanh." })}{" "}
                  {L({ en: "Next try", vi: "Thử lại lúc" })}: {when(d.down.until)}.{" "}
                  <button className="btn outline sm" disabled={busy} onClick={() => send({ action: "retry" })}><RefreshCw size={13} /> {L({ en: "Try now", vi: "Thử lại ngay" })}</button>
                </div>
              )}
              <div className="card mt" role="radiogroup" aria-label={L({ en: "Market data source", vi: "Nguồn dữ liệu thị trường" })}>
                {options.map((o) => {
                  const blocked = o.mode !== "auto" && !!o.missing;
                  return (
                    <label key={o.mode} className="row" style={{ gap: 12, alignItems: "flex-start", padding: "10px 0", cursor: blocked ? "not-allowed" : "pointer", opacity: blocked ? 0.6 : 1 }}>
                      <input type="radio" name="mode" checked={d.mode === o.mode} disabled={busy || blocked} onChange={() => send({ mode: o.mode })} style={{ marginTop: 4 }} />
                      <span style={{ flex: 1 }}>
                        <b>{o.title}</b>
                        <span className="muted" style={{ display: "block", fontSize: 13.5 }}>{o.text}</span>
                        {o.missing && <span style={{ display: "block", fontSize: 13 }}>{blocked ? <>{L({ en: "Missing on the server", vi: "Server chưa có" })}: <code>{o.missing}</code></> : o.missing}</span>}
                      </span>
                    </label>
                  );
                })}
                {d.changedAt && <p className="muted" style={{ fontSize: 12.5, marginBottom: 0 }}>{L({ en: "Last changed", vi: "Đổi lần cuối" })}: {when(d.changedAt)}</p>}
              </div>
              {u && (
                <div className="card mt">
                  <h3 style={{ marginTop: 0 }}>{L({ en: "CoinMarketCap credits this month", vi: "Hạn mức CoinMarketCap tháng này" })}</h3>
                  {u.error ? <div className="alert bad">{u.error}</div> : (
                    <p style={{ marginBottom: 0 }}>
                      {L({ en: "Used", vi: "Đã dùng" })} <b>{u.used?.toLocaleString() ?? "?"}</b> / {u.limit?.toLocaleString() ?? "?"} · {L({ en: "left", vi: "còn" })} {u.left?.toLocaleString() ?? "?"}
                      {u.resetAt && <> · {L({ en: "resets", vi: "làm mới" })} {when(u.resetAt)}</>}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </Page>
  );
}
