"use client";
// Dropdown for a connected wallet chip: full address, copy, open in explorer, disconnect.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Copy, ExternalLink, LogOut } from "lucide-react";
import { useI18n } from "@/components/i18n";

export function WalletMenu({
  label,
  address,
  wallet,
  network,
  explorerUrl,
  onDisconnect,
  dot,
  dark,
  extra,
}: {
  label: ReactNode;
  address: string;
  wallet: string;
  network: string;
  explorerUrl?: string;
  onDisconnect: () => void | Promise<void>;
  dot?: ReactNode;
  dark?: boolean;
  extra?: ReactNode;
}) {
  const { L } = useI18n();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      // fallback for browsers without clipboard permission
      const ta = document.createElement("textarea");
      ta.value = address;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="wmenu" ref={ref}>
      <button className={`btn sm ${dark ? "white" : "outline"} wmenu-trigger`} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        {dot} {label} <ChevronDown size={13} className={open ? "rot" : ""} />
      </button>
      {open && (
        <div className="wmenu-pop" role="menu">
          <div className="wmenu-head">
            <div className="wmenu-wallet">
              {wallet} <span>· {network}</span>
            </div>
            <div className="wmenu-addr mono">{address}</div>
          </div>
          {extra && <div onClick={() => setOpen(false)}>{extra}</div>}
          <button role="menuitem" className="wmenu-item" onClick={copy}>
            {copied ? <Check size={15} className="ok-t" /> : <Copy size={15} />} {copied ? L({ en: "Copied", vi: "Đã sao chép" }) : L({ en: "Copy address", vi: "Sao chép địa chỉ" })}
          </button>
          {explorerUrl && (
            <a role="menuitem" className="wmenu-item" href={explorerUrl} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
              <ExternalLink size={15} /> {L({ en: "View on explorer", vi: "Xem trên explorer" })}
            </a>
          )}
          <button
            role="menuitem"
            className="wmenu-item danger"
            onClick={async () => {
              setOpen(false);
              await onDisconnect();
            }}
          >
            <LogOut size={15} /> {L({ en: "Disconnect", vi: "Ngắt kết nối" })}
          </button>
        </div>
      )}
    </div>
  );
}
