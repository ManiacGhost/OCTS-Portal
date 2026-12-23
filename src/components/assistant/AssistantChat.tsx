import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowUp, Square, Search, AlertCircle, CheckCircle2, FilePlus, Save, LayoutGrid, SquarePen, PanelLeft, Trash2, History } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { usePersona } from '../../context/PersonaContext';
import { canAuthor, selfApproves } from '../../auth/permissions';
import { usePlacementsAndCreatives } from '../../data/placementCreativeStore';
import { useBrevoEmails } from '../../services/brevo/client';
import { useDictionary } from '../../data/kiteDictionary';
import { useAssetLibrary } from '../../services/assets/assetLibrary';
import { campaignIdOf } from '../../data/approvalStatus';
import { useAssistant, ChatItem, ChatSummary } from '../../services/assistant/chat';
import { ToolData, CampaignDraft } from '../../services/assistant/tools';
import { Button, Badge } from '../ui';
import { ChatMarkdown } from './ChatMarkdown';
import { ThemeToggle } from '../../theme/ThemeToggle';

/**
 * "Ask Tagging360": a chat, powered by Claude, that answers questions about the brand's campaigns, tactics, placements
 * and creatives, and drafts new campaigns. A drafted campaign is only created when the user clicks Create on its card.
 */
export const AssistantChat: React.FC<{
  className?: string;
  /** large heading shown above the composer while the chat is empty */
  greeting?: string;
  /** true while the user is typing, has the box focused, or is waiting for an answer */
  onEngagedChange?: (engaged: boolean) => void;
}> = ({ className = '', greeting = 'How can I help with your campaigns today?', onEngagedChange }) => {
  const { user } = useAuth();
  const { campaigns, activeBrand, selectedMarket, addCampaign, showToast, brands, keyMessages, programs, analytics } = usePersona();
  const { placements, creatives } = usePlacementsAndCreatives();
  const emails = useBrevoEmails();
  const dict = useDictionary();
  const library = useAssetLibrary();
  const canCreate = canAuthor(user?.role);
  const autoApprove = selfApproves(user?.role);

  // tools read the latest data, not the data from when the message was sent
  const dataRef = useRef<ToolData>(null as unknown as ToolData);
  dataRef.current = {
    records: campaigns,
    placements,
    creatives,
    emails,
    assets: library.assets,
    brand: activeBrand,
    brands,
    dict,
    keyMessages,
    programs,
    analytics,
    canCreate,
    canAuthor: canCreate,
  };

  const chat = useAssistant(
    `${user?.id || 'anon'}.${activeBrand?.id || 'none'}`,
    {
      userName: user?.name,
      role: user?.role,
      organization: user?.organization,
      brand: activeBrand?.name,
      market: selectedMarket,
      today: new Date().toISOString().slice(0, 10),
      canCreateCampaigns: canCreate,
    },
    () => dataRef.current
  );

  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  // once there is a conversation it fills the screen; "Workspaces" tucks it away (it is kept) to show the landing page
  const [minimized, setMinimized] = useState(false);
  // the full-screen chat is open on a fresh chat or the history, with no conversation showing yet
  const [browsing, setBrowsing] = useState(false);
  // history sidebar: open by default on wide screens
  const [side, setSide] = useState(() => typeof window === 'undefined' || window.innerWidth >= 768);
  // a chat kept from earlier starts tucked away, behind "Recent chats"
  const tucked = minimized || chat.restored;
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // "engaged": typing, focused or waiting. It turns on at once and off a moment later, so a click on Send
  // (which takes the focus away from the box) doesn't make the page jump.
  const engagedNow = focused || !!text.trim() || chat.busy || (chat.items.length > 0 && !tucked) || browsing;
  const [engaged, setEngaged] = useState(false);
  useEffect(() => {
    if (engagedNow) {
      setEngaged(true);
      return;
    }
    const t = setTimeout(() => setEngaged(false), 600);
    return () => clearTimeout(t);
  }, [engagedNow]);
  useEffect(() => {
    onEngagedChange?.(engaged);
    if (engaged) rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engaged]);

  // keep the newest message in view
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.items, chat.busy]);

  const hasChat = chat.items.length > 0;
  const panel = (hasChat && !tucked) || browsing;
  const empty = !panel;

  // the full-screen chat owns the scroll: the page behind it stays still
  useEffect(() => {
    if (empty) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
    };
  }, [empty]);

  // the box grows with what is typed
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, empty ? 200 : 140)}px`;
  }, [text, empty]);

  const openChat = (id: string) => {
    chat.open(id);
    setMinimized(false);
    setBrowsing(true);
    if (window.innerWidth < 768) setSide(false);
  };
  const newChat = () => {
    chat.reset();
    setMinimized(false);
    setBrowsing(true);
    setText('');
    setTimeout(() => inputRef.current?.focus(), 0);
  };
  const toWorkspaces = () => {
    setMinimized(true);
    setBrowsing(false);
  };

  const submit = (t = text) => {
    if (!t.trim() || chat.busy) return;
    setMinimized(false);
    chat.send(t);
    setText('');
  };

  const suggestions = [
    'What is waiting for approval?',
    'Show my latest campaigns and their tactics',
    canCreate ? 'Create an Always On campaign for HCPs starting next month' : 'Which tactics are email tactics?',
    'Which creatives use an email asset, and were they sent?',
  ];

  const last = chat.items[chat.items.length - 1];
  const thinking = chat.busy && !(last?.kind === 'assistant' && last.text);
  const brandShort = activeBrand?.name.split(/[ (]/)[0] || 'your brand';

  const chips = (
    <div className="flex flex-wrap justify-center gap-2 mt-4">
      {suggestions.map(s => (
        <button
          key={s}
          type="button"
          onClick={() => submit(s)}
          className="text-[12.5px] text-slate-600 bg-white/80 hover:bg-white hover:text-navy-900 border border-slate-200 hover:border-navy-200 rounded-full px-3.5 py-1.5 shadow-sm transition"
        >
          {s}
        </button>
      ))}
    </div>
  );

  const composer = (
    <div
      className={`bg-white border rounded-2xl transition ${
        empty ? 'shadow-xl' : 'shadow-sm'
      } ${focused ? 'border-navy-400 ring-4 ring-navy-500/10' : 'border-slate-300 hover:border-slate-400'}`}
    >
      <textarea
        ref={inputRef}
        rows={empty ? 2 : 1}
        value={text}
        onChange={e => setText(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
          if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur();
        }}
        placeholder={canCreate ? 'Ask a question or describe a campaign to create' : 'Ask about a campaign, tactic, placement or creative'}
        aria-label="Message Ask Tagging360"
        className={`block w-full resize-none bg-transparent border-0 outline-none focus:ring-0 focus:shadow-none text-slate-900 px-4 pt-3.5 pb-1 ${
          empty ? 'text-[15px]' : 'text-[13.5px]'
        }`}
      />
      <div className="flex items-center gap-2 px-3 pb-2.5 pt-1">
        <span className="inline-flex items-center gap-1.5 text-2xs text-slate-400 pl-1">
          <Sparkles className="w-3 h-3" />
          {brandShort} data
        </span>
        {empty && chat.chats.length > 0 && (
          <button
            type="button"
            onClick={() => (setBrowsing(true), setMinimized(false), chat.resume())}
            className="inline-flex items-center gap-1 text-2xs text-slate-400 hover:text-navy-700 ml-2"
            title="Open your previous chats"
          >
            <History className="w-3 h-3" />
            Chat history
          </button>
        )}
        <div className="ml-auto">
          {chat.busy ? (
            <Button size="icon-sm" variant="secondary" onClick={chat.stop} aria-label="Stop" title="Stop">
              <Square className="w-3.5 h-3.5 fill-current" />
            </Button>
          ) : (
            <Button size="icon-sm" variant="primary" onClick={() => submit()} disabled={!text.trim()} aria-label="Send" title="Send (Enter)">
              <ArrowUp className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  // ---- empty: a greeting and one big box, like a fresh chat
  if (empty) {
    return (
      <div ref={rootRef} className={`w-full ${className}`}>
        <h2 className="font-wordmark text-center text-[28px] sm:text-[32px] leading-tight text-slate-900 mb-6 flex items-center justify-center gap-3">
          <Sparkles className="w-7 h-7 text-navy-600 shrink-0" />
          {greeting}
        </h2>
        {composer}
        {chips}
      </div>
    );
  }

  // ---- a conversation
  return (
    <div ref={rootRef} role="dialog" aria-label="Ask Tagging360" className="fixed inset-0 z-40 flex flex-col bg-slate-50 chat-open">
      <div className="flex items-center gap-3 px-3 sm:px-5 h-14 bg-white border-b border-slate-200 shrink-0">
        <Button size="icon-sm" variant="ghost" onClick={() => setSide(v => !v)} aria-label={side ? 'Hide chat history' : 'Show chat history'} title={side ? 'Hide chat history' : 'Show chat history'}>
          <PanelLeft className="w-4 h-4" />
        </Button>
        <img src="/logo-icon.png" alt="" className="h-7 w-auto logo-on-light" />
        <div className="min-w-0">
          <h2 className="text-[14px] font-bold text-slate-900 leading-tight">Ask Tagging360</h2>
          <p className="text-2xs text-slate-500 truncate">{activeBrand?.name || 'No brand chosen'}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Button size="sm" variant="ghost" icon={<LayoutGrid className="w-3.5 h-3.5" />} onClick={toWorkspaces} title="Back to the landing page; your chats are kept">
            Workspaces
          </Button>
          <Button size="sm" variant="secondary" icon={<SquarePen className="w-3.5 h-3.5" />} onClick={newChat} disabled={!hasChat && !chat.busy}>
            New chat
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex relative">
      {side && (
        <>
          <div className="md:hidden absolute inset-0 bg-slate-900/20 z-10" onClick={() => setSide(false)} aria-hidden />
          <HistorySidebar chats={chat.chats} activeId={chat.activeId} onOpen={openChat} onNew={newChat} onDelete={chat.remove} />
        </>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
      {!hasChat ? (
        <div className="flex-1 min-h-0 overflow-y-auto flex items-center">
          <div className="w-full max-w-3xl mx-auto px-5 py-10">
            <h2 className="font-wordmark text-center text-[26px] leading-tight text-slate-900 mb-6 flex items-center justify-center gap-3">
              <Sparkles className="w-6 h-6 text-navy-600 shrink-0" />
              {greeting}
            </h2>
            {composer}
            {chips}
          </div>
        </div>
      ) : (
      <>
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto" aria-live="polite">
        <div className="max-w-3xl mx-auto px-5 py-8 space-y-4">
          {chat.items.map((it, i) => (
            <Item
              key={i}
              item={it}
              onCreate={async (draft, asDraft) => {
                const res = await addCampaign({
                  campaignName: draft.campaignName,
                  startDate: draft.startDate,
                  endDate: draft.endDate,
                  therapeuticAreaId: draft.therapeuticAreaId,
                  brandId: draft.brandId,
                  keyMessageCategoryId: '',
                  keyMessageSubcategoryId: '',
                  formulaInputs: draft.formulaInputs,
                  campaignCode: draft.taxonomyString,
                  taxonomyString: draft.taxonomyString,
                  targetAudience: draft.audience,
                  region: selectedMarket || 'US Commercial',
                  quarter: draft.quarter,
                  agencyOwner: user?.organization || 'Klick Health',
                  status: asDraft ? 'draft' : 'submitted',
                  notes: asDraft ? 'Saved as a draft from Ask Tagging360' : 'Created with Ask Tagging360',
                });
                if (!res) return;
                chat.settleDraft(i, asDraft ? 'saved' : 'created', campaignIdOf(res));
                showToast(asDraft ? 'Draft campaign saved' : autoApprove ? 'Campaign created and approved' : 'Campaign created and sent for approval', 'success');
              }}
              isDuplicate={d => campaigns.some(c => !c.parentCampaignId && c.taxonomyString === d.taxonomyString)}
              autoApprove={autoApprove}
            />
          ))}
          {thinking && (
            <div className="flex items-center gap-2 text-[12.5px] text-slate-500 pl-1">
              <span className="flex gap-1">
                {[0, 1, 2].map(d => (
                  <span key={d} className="w-1.5 h-1.5 rounded-full bg-navy-400 animate-bounce" style={{ animationDelay: `${d * 140}ms` }} />
                ))}
              </span>
              Thinking
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 px-4 pb-4 pt-2 bg-gradient-to-t from-slate-50 via-slate-50 to-slate-50/0">
        <div className="max-w-3xl mx-auto">
          {composer}
          <p className="text-2xs text-slate-400 mt-1.5 text-center">Answers come from this portal's data. Check the details before you act on them.</p>
        </div>
      </div>
      </>
      )}
      </div>
      </div>
    </div>
  );
};

function groupOf(iso: string): string {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'Previous 7 days' : days < 30 ? 'Previous 30 days' : 'Older';
}

const HistorySidebar: React.FC<{
  chats: ChatSummary[];
  activeId: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}> = ({ chats, activeId, onOpen, onNew, onDelete }) => {
  const [confirm, setConfirm] = useState<string | null>(null);
  const groups: { name: string; chats: ChatSummary[] }[] = [];
  for (const c of chats) {
    const g = groupOf(c.updatedAt);
    const last = groups[groups.length - 1];
    if (last?.name === g) last.chats.push(c);
    else groups.push({ name: g, chats: [c] });
  }
  return (
    <aside aria-label="Chat history" className="absolute md:static inset-y-0 left-0 z-20 w-72 md:w-64 shrink-0 flex flex-col bg-white border-r border-slate-200 shadow-xl md:shadow-none">
      <div className="p-3 shrink-0">
        <button
          type="button"
          onClick={onNew}
          className="w-full flex items-center gap-2 text-[13px] font-medium text-slate-700 hover:text-navy-900 bg-slate-50 hover:bg-navy-50 border border-slate-200 hover:border-navy-200 rounded-lg px-3 py-2 transition"
        >
          <SquarePen className="w-3.5 h-3.5" />
          New chat
        </button>
      </div>
      <nav className="flex-1 min-h-0 overflow-y-auto px-2 pb-3">
        {chats.length === 0 ? (
          <p className="text-[12px] text-slate-400 px-2 py-3">Your chats will appear here.</p>
        ) : (
          groups.map(g => (
            <div key={g.name} className="mb-3">
              <div className="text-2xs font-semibold uppercase tracking-[0.12em] text-slate-400 px-2 py-1.5">{g.name}</div>
              {g.chats.map(c => {
                const active = c.id === activeId;
                return confirm === c.id ? (
                  <div key={c.id} className="flex items-center gap-1.5 rounded-lg bg-red-50 px-2 py-1.5 mb-0.5">
                    <span className="text-[12px] text-red-800 flex-1 truncate">Delete this chat?</span>
                    <button type="button" onClick={() => (onDelete(c.id), setConfirm(null))} className="text-2xs font-semibold text-red-700 hover:text-red-900 px-1.5">
                      Delete
                    </button>
                    <button type="button" onClick={() => setConfirm(null)} className="text-2xs font-medium text-slate-500 hover:text-slate-800 px-1.5">
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div key={c.id} className={`group flex items-center rounded-lg mb-0.5 transition ${active ? 'bg-navy-50 text-navy-900' : 'text-slate-700 hover:bg-slate-100'}`}>
                    <button type="button" onClick={() => onOpen(c.id)} aria-current={active ? 'true' : undefined} title={c.title} className="flex-1 min-w-0 text-left text-[12.5px] px-2.5 py-1.5 truncate">
                      {c.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirm(c.id)}
                      aria-label={`Delete chat: ${c.title}`}
                      title="Delete chat"
                      className="shrink-0 p-1.5 mr-0.5 rounded-md text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </nav>
      <p className="shrink-0 text-2xs text-slate-400 px-4 py-2.5 border-t border-slate-100">Chats are kept in this browser, for this brand.</p>
    </aside>
  );
};

const Item: React.FC<{
  item: ChatItem;
  onCreate: (d: CampaignDraft, asDraft: boolean) => Promise<void>;
  isDuplicate: (d: CampaignDraft) => boolean;
  autoApprove: boolean;
}> = ({ item, onCreate, isDuplicate, autoApprove }) => {
  switch (item.kind) {
    case 'user':
      return (
        <div className="flex justify-end">
          <div className="max-w-[85%] bg-navy-700 text-white text-[13.5px] leading-relaxed rounded-2xl rounded-br-md px-3.5 py-2 whitespace-pre-wrap">{item.text}</div>
        </div>
      );
    case 'assistant':
      return item.text.trim() ? (
        <div className="max-w-[92%]">
          <ChatMarkdown text={item.text} />
        </div>
      ) : null;
    case 'activity':
      return (
        <div className={`flex items-center gap-1.5 text-2xs ${item.error ? 'text-amber-700' : 'text-slate-400'}`}>
          {item.error ? <AlertCircle className="w-3 h-3" /> : <Search className="w-3 h-3" />}
          {item.label}
        </div>
      );
    case 'notice':
      return (
        <div className={`text-[12.5px] rounded-lg px-3 py-2 border ${item.tone === 'error' ? 'bg-red-50 border-red-200 text-red-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
          {item.text}
        </div>
      );
    case 'draft':
      return <DraftCard item={item} onCreate={onCreate} duplicate={item.state === 'open' && isDuplicate(item.draft)} autoApprove={autoApprove} />;
  }
};

const DraftCard: React.FC<{
  item: Extract<ChatItem, { kind: 'draft' }>;
  onCreate: (d: CampaignDraft, asDraft: boolean) => Promise<void>;
  duplicate: boolean;
  autoApprove: boolean;
}> = ({ item, onCreate, duplicate, autoApprove }) => {
  const [busy, setBusy] = useState<'' | 'create' | 'draft'>('');
  const { draft } = item;
  const run = async (asDraft: boolean) => {
    setBusy(asDraft ? 'draft' : 'create');
    try {
      await onCreate(draft, asDraft);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="border border-navy-200 bg-navy-50/40 rounded-xl overflow-hidden max-w-xl">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-navy-100 bg-white">
        <FilePlus className="w-4 h-4 text-navy-700" />
        <span className="text-[13px] font-semibold text-slate-900 truncate">{draft.campaignName}</span>
        <Badge tone={item.state === 'open' ? 'navy' : 'green'} className="ml-auto shrink-0">
          {item.state === 'open' ? 'Draft for you to check' : item.state === 'created' ? 'Created' : 'Saved as draft'}
        </Badge>
      </div>
      <div className="px-4 py-3 space-y-3">
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
          {draft.rows.map(r => (
            <div key={r.label} className={`min-w-0 ${r.label === 'Dates' ? 'col-span-2' : ''}`}>
              <dt className="text-2xs text-slate-500">{r.label}</dt>
              <dd className="text-[12.5px] font-medium text-slate-800 break-words">{r.value || '-'}</dd>
            </div>
          ))}
        </dl>
        <div>
          <div className="text-2xs text-slate-500">Taxonomy string</div>
          <div className="font-mono text-[11.5px] text-slate-800 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 mt-0.5 break-all">{draft.taxonomyString}</div>
        </div>
        {item.state === 'open' ? (
          duplicate ? (
            <p className="text-[12.5px] text-amber-800">A campaign with this taxonomy string already exists, so this draft can't be created.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" loading={busy === 'create'} disabled={!!busy} icon={<CheckCircle2 className="w-3.5 h-3.5" />} onClick={() => run(false)}>
                {autoApprove ? 'Create campaign' : 'Create and send for approval'}
              </Button>
              <Button size="sm" loading={busy === 'draft'} disabled={!!busy} icon={<Save className="w-3.5 h-3.5" />} onClick={() => run(true)}>
                Save as draft
              </Button>
            </div>
          )
        ) : (
          <p className="text-[12.5px] text-slate-700">
            {item.state === 'created' ? 'Campaign' : 'Draft'}{' '}
            <Link to={`/overview?campaign=${encodeURIComponent(item.campaignId || '')}`} className="font-semibold text-navy-700 underline underline-offset-2">
              {item.campaignId}
            </Link>{' '}
            {item.state === 'created' ? (autoApprove ? 'is created and approved.' : 'is created and waiting for approval.') : 'is saved.'}
          </p>
        )}
      </div>
    </div>
  );
};
