"use client";
import { useEffect, useMemo, useState } from "react";
import { useReadContract } from "wagmi";
import { sepolia } from "wagmi/chains";
import type { Address, Hex } from "viem";
import { Dices, Trophy } from "lucide-react";
import { Addr, Badge, NeedsDeploy, NextStep, Page, PageHead, Timeline, short, useRunner } from "@/components/ui";
import { defaultTokens, getJson, useTokenLists, type TokenRef } from "@/components/token-picker";
import { WatchButton } from "@/components/watch-button";
import { useDeployment } from "@/components/deployment";
import { useI18n } from "@/components/i18n";
import { useTracked } from "@/components/hooks";
import { createAndDraw } from "@/lib/actions";
import { AIRDROP_ABI } from "@/lib/chain";

type Plan = { symbol: string; eligible: Address[]; datasetHash: Hex; numWinners: number; rule: string };

export default function AirdropPage() {
  const { L } = useI18n();
  const { deployment } = useDeployment();
  const { rows } = useTracked();
  const lists = useTokenLists("base");
  const runner = useRunner();

  const choices: TokenRef[] = useMemo(() => {
    const onchain = rows.filter((r) => r.guard?.ok).map((r) => ({ network: "base", address: r.address.toLowerCase(), symbol: r.symbol }));
    return onchain.length ? onchain : defaultTokens(lists, 5);
  }, [rows, lists]);
  const [pick, setPick] = useState<string>("");
  const token = choices.find((c) => c.address === pick) ?? choices[0];

  const [plan, setPlan] = useState<Plan | null>(null);
  useEffect(() => {
    if (!token) return;
    setPlan(null);
    const base = `/api/ui/eligible/${token.network}/${token.address}?winners=5`;
    getJson<Plan>(`${base}&minUsd=100`)
      .then((p) => (p.eligible.length >= 5 ? p : getJson<Plan>(`${base}&minUsd=10`)))
      .then(setPlan)
      .catch(() => setPlan(null));
  }, [token?.address]); // eslint-disable-line react-hooks/exhaustive-deps

  const [roundId, setRoundId] = useState<bigint | null>(null);
  const count = useReadContract({ chainId: sepolia.id, address: deployment?.FairAirdrop, abi: AIRDROP_ABI, functionName: "roundCount", query: { enabled: !!deployment, refetchInterval: 15_000 } });
  const shown = roundId ?? (count.data && count.data > 0n ? count.data : null);
  const round = useReadContract({
    chainId: sepolia.id,
    address: deployment?.FairAirdrop,
    abi: AIRDROP_ABI,
    functionName: "getRound",
    args: shown ? [shown] : undefined,
    query: { enabled: !!deployment && !!shown, refetchInterval: (q) => (q.state.data?.[3] ? false : 6_000) },
  });

  const fulfilled = round.data?.[3] ?? false;
  const stage = !plan ? 0 : runner.busy ? (runner.lines.some((l) => l.msg.includes("VRF requested")) ? 3 : 2) : shown && fulfilled ? 4 : roundId && !fulfilled ? 3 : 1;
  const STEPS = ["Buyers", "Commit", "VRF", "Winners"];
  const noVrf = deployment && !deployment.vrfSubId;

  return (
    <Page>
      <PageHead
        docs="https://docs.chain.link/vrf"
        eyebrow={L({ en: "04 · Chainlink VRF v2.5", vi: "04 · Chainlink VRF v2.5" })}
        title={L({ en: "Fair airdrop", vi: "Airdrop công bằng" })}
        sub={L({ en: "Run a provably fair airdrop for any community. Eligible wallets are the token's real recent buyers from CoinGecko; the list is committed onchain, then Chainlink VRF picks the winners. Nobody can choose them. Costs about 0.003 Sepolia ETH for the randomness.", vi: "Tổ chức airdrop công bằng, kiểm chứng được cho bất kỳ cộng đồng nào. Ví đủ điều kiện là người mua thật gần đây của token (theo CoinGecko); danh sách được lưu onchain, rồi Chainlink VRF bốc người thắng. Không ai chọn được. Phí ngẫu nhiên khoảng 0,003 Sepolia ETH." })}
      />
      <NeedsDeploy />
      {noVrf && (
        <div className="alert warn mt"><span><b>VRF is not set up yet.</b> One more step on the setup page.</span><NextStep href="/setup" label="Finish setup" /></div>
      )}

      <div className="grid g2 mt">
        <div className="card">
          <div className="row between">
            <h3>1 · Choose a token</h3>
            {plan && <Badge kind="info">{plan.eligible.length} eligible</Badge>}
          </div>
          <div className="row mt" style={{ flexWrap: "nowrap" }}>
            <select className="input" style={{ flex: 1 }} value={token?.address ?? ""} onChange={(e) => setPick(e.target.value)}>
              {choices.map((c) => <option key={c.address} value={c.address}>{c.symbol ?? c.address}</option>)}
            </select>
            {token && <WatchButton network={token.network} address={token.address} symbol={token.symbol} size="sm" />}
          </div>
          <p className="muted mt">{plan ? `Rule: ${plan.rule} (last 24h). The list hash ${short(plan.datasetHash, 10)} is stored with the round.` : "Loading buyers from CoinGecko…"}</p>
          <button
            className="btn lg mt"
            style={{ width: "100%", justifyContent: "center" }}
            disabled={!plan || !plan.numWinners || runner.busy || !deployment?.vrfSubId}
            onClick={() =>
              runner.run(async (w, p, step) => {
                setRoundId(null);
                const id = await createAndDraw(w, p, deployment!, plan!.datasetHash, plan!.eligible, plan!.numWinners, step);
                setRoundId(id);
              })
            }
          >
            <Dices size={17} /> {runner.busy ? "Working…" : `Draw ${plan?.numWinners ?? 5} winners with Chainlink VRF`}
          </button>
          <Timeline lines={runner.lines} busy={runner.busy} />
        </div>

        <div className="card">
          <div className="stepper">
            {STEPS.map((s, i) => (
              <div key={s} className={`st ${stage > i + 1 || (i === 3 && stage === 4) ? "done" : stage === i + 1 ? "now" : ""}`} style={{ flex: i === 3 ? "0 0 auto" : 1 }}>
                <span className="c">{i + 1}</span>
                <span>{s}</span>
                {i < 3 && <span className="bar" />}
              </div>
            ))}
          </div>
          {shown && round.data ? (
            <>
              <div className="row between mt">
                <h3 style={{ margin: 0 }}>Round #{shown.toString()}</h3>
                {fulfilled ? <Badge kind="ok">Winners drawn</Badge> : <Badge kind="warn">Waiting for VRF (1–3 min)</Badge>}
              </div>
              <p className="muted">{round.data[1].toString()} eligible wallets · {round.data[2]} winners · contract <Addr a={deployment?.FairAirdrop} /></p>
              {fulfilled ? (
                <ol className="winners">
                  {round.data[4].map((w) => (
                    <li key={w}><span className="row" style={{ gap: 6 }}><Trophy size={14} color="rgb(var(--warn))" /> <Addr a={w} /></span></li>
                  ))}
                </ol>
              ) : (
                <div className="muted mt">The Chainlink VRF node answers after a few blocks. This card updates by itself.</div>
              )}
              {fulfilled && <div className="mt"><NextStep href="/marketplace" label="Next: agent API" /></div>}
            </>
          ) : (
            <p className="muted mt">No rounds yet. Pick a token and press the button.</p>
          )}
        </div>
      </div>
    </Page>
  );
}
