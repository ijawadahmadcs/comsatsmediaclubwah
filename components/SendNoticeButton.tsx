"use client";

import { useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { normalizeWhatsAppNumber, type NoticeType } from "@/lib/notices";

type Audience = "staff" | "teamlead";

type Member = {
  _id: string;
  name: string;
  team?: string;
  areaOfInterest?: string;
  role?: string;
  contactNumber?: string;
  isPublic?: boolean;
};

type MemberListResponse = {
  members?: Member[];
  message?: string;
  error?: string;
};

type NoticeResponse = {
  member?: {
    id: string;
    name: string;
    team: string;
    contactNumber: string;
  };
  issuer?: {
    name: string;
    role: string;
  };
  message?: string;
  error?: string;
};

const NOTICE_LABELS: Record<NoticeType, string> = {
  warning: "Warning letter",
  termination: "Termination letter",
};

export default function SendNoticeButton({ audience }: { audience: Audience }) {
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [noticeType, setNoticeType] = useState<NoticeType>("warning");
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [whatsAppUrl, setWhatsAppUrl] = useState("");

  async function showDialog() {
    setOpen(true);
    setLoadingMembers(true);
    setError("");
    setWhatsAppUrl("");
    try {
      const endpoint = audience === "staff" ? "/api/admin/team" : "/api/team-lead/members";
      const response = await fetch(endpoint);
      const result = (await response.json()) as MemberListResponse;
      if (!response.ok) throw new Error(result.message || result.error || "Unable to load members.");
      const visibleMembers = (result.members || []).filter((member) => audience !== "staff" || member.isPublic !== false);
      setMembers(visibleMembers);
      setSelectedMemberId(visibleMembers[0]?._id || "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load members.");
    } finally {
      setLoadingMembers(false);
    }
  }

  async function prepareNotice() {
    const selectedMember = members.find((member) => member._id === selectedMemberId);
    if (!selectedMember) {
      setError("Select a team member first.");
      return;
    }

    const phone = selectedMember.contactNumber ? normalizeWhatsAppNumber(selectedMember.contactNumber) : null;
    if (!phone) {
      setError("This member has no valid WhatsApp number on file.");
      return;
    }

    const whatsappTab = window.open("about:blank", "_blank");
    setSending(true);
    setError("");
    setWhatsAppUrl("");
    try {
      const response = await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: selectedMember._id, noticeType }),
      });
      const result = (await response.json()) as NoticeResponse;
      if (!response.ok || !result.member || !result.issuer) {
        throw new Error(result.message || result.error || "Unable to prepare this notice.");
      }

      const { buildNoticePdf } = await import("@/lib/noticePdf");
      const date = new Intl.DateTimeFormat("en-PK", {
        dateStyle: "long",
        timeZone: "Asia/Karachi",
      }).format(new Date());
      const pdf = await buildNoticePdf(noticeType, {
        noticeDate: date,
        effectiveDate: date,
        memberName: result.member.name,
        teamName: result.member.team,
        issuerName: result.issuer.name,
        issuerRole: result.issuer.role,
      });
      const safeName = result.member.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "member";
      const downloadUrl = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `${safeName}-${noticeType}-letter.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 30_000);

      const chatUrl = `https://wa.me/${phone}?text=${encodeURIComponent(`Please find your ${NOTICE_LABELS[noticeType].toLowerCase()} attached.`)}`;
      if (whatsappTab) {
        whatsappTab.opener = null;
        whatsappTab.location.href = chatUrl;
      } else {
        setWhatsAppUrl(chatUrl);
      }
    } catch (sendError) {
      whatsappTab?.close();
      setError(sendError instanceof Error ? sendError.message : "Unable to prepare this notice.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void showDialog()}
        className="inline-flex w-fit items-center gap-2 rounded-xl border border-emerald-300/25 bg-emerald-300/[0.08] px-4 py-3 text-sm font-medium text-emerald-100 transition hover:border-emerald-200/45 hover:bg-emerald-300/[0.14]"
      >
        <MessageCircle size={16} />
        Send Notice
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="send-notice-title"
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#10161a] p-5 text-white shadow-2xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-emerald-200/65">Member communication</p>
                <h2 id="send-notice-title" className="mt-2 text-xl font-semibold">Prepare a notice</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notice dialog"
                disabled={sending}
                className="rounded-lg border border-white/10 p-2 text-white/55 transition hover:text-white disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <label htmlFor="notice-member" className="mt-6 block text-sm text-white/70">Select member</label>
            <select
              id="notice-member"
              value={selectedMemberId}
              onChange={(event) => setSelectedMemberId(event.target.value)}
              disabled={loadingMembers || sending || members.length === 0}
              className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none focus:border-emerald-200/50 disabled:opacity-50"
            >
              {loadingMembers && <option value="">Loading members...</option>}
              {!loadingMembers && members.length === 0 && <option value="">No eligible members found</option>}
              {members.map((member) => (
                <option key={member._id} value={member._id}>
                  {member.name} · {member.team || member.areaOfInterest || member.role || "Team member"}
                </option>
              ))}
            </select>

            <label htmlFor="notice-type" className="mt-5 block text-sm text-white/70">Notice type</label>
            <select
              id="notice-type"
              value={noticeType}
              onChange={(event) => setNoticeType(event.target.value as NoticeType)}
              disabled={sending}
              className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm text-white outline-none focus:border-emerald-200/50 disabled:opacity-50"
            >
              {Object.entries(NOTICE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>

            <p className="mt-4 text-xs leading-5 text-white/45">
              The filled template downloads as a PDF, then WhatsApp opens to the member&apos;s number. Attach the downloaded PDF in the chat to send it.
            </p>
            {error && <p role="alert" className="mt-4 rounded-lg border border-red-300/20 bg-red-300/[0.07] p-3 text-sm text-red-100">{error}</p>}
            {whatsAppUrl && (
              <a href={whatsAppUrl} target="_blank" rel="noreferrer" className="mt-4 inline-block text-sm text-emerald-200 underline underline-offset-4">
                Open WhatsApp chat
              </a>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={sending}
                className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-white/65 transition hover:text-white disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void prepareNotice()}
                disabled={loadingMembers || sending || !selectedMemberId}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-200 px-4 py-2.5 text-sm font-semibold text-[#07120f] transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <MessageCircle size={15} />
                {sending ? "Preparing PDF..." : "Download PDF & Open WhatsApp"}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
