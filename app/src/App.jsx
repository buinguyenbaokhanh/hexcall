import React, { useState, useEffect, useRef } from "react";
import {
  AlertTriangle, Clock3, ChevronDown, Database, Globe2,
  RefreshCw, Search, WifiOff, Layers, PanelLeftClose, PanelLeftOpen, Monitor,
} from "lucide-react";
import { ChampionProvider } from "./ChampionPeek.jsx";
import { PairingProvider } from "./Pairings.jsx";
import SiteSearch from "./SiteSearch.jsx";
import { ListingVisit, useBrowseHistory } from "./browse.jsx";
import Navigation, { clearCompLink, currentPage, pageFor, sharedComp } from "./Navigation.jsx";
import Review from "./Review.jsx";
import CompBuild from "./CompBuild.jsx";
import { CompName } from "./CompLabels.jsx";
import useInventory from "./useInventory.js";
import Advisor from "./Advisor.jsx";
import AugmentsTab from "./Augments.jsx";
import ChampionsTab from "./Champions.jsx";
import CompsTab from "./Comps.jsx";
import { CompCopyActions } from "./TeamCodeButton.jsx";
import ItemsTab from "./Items.jsx";
import TraitsTab from "./Traits.jsx";
import TrendsTab from "./Trends.jsx";
import ChatDock from "./ChatDock.jsx";
import { FocusProvider } from "./focus.jsx";
import Dialog from "./Dialog.jsx";
import { apiBase, staticMode, sampleLabel, useCatalog, useStatsFeed } from "./feed.js";
import { timeAgo } from "./table.jsx";

const SETS = { 18: "Enchanted Wilds", 19: "Prismatic Tour" };
const exactTime = (seconds) => new Date(seconds * 1000).toLocaleString("en-US", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  second: "2-digit", timeZoneName: "short",
});

// Global covers the three platforms sampled by the hosted daily workflow.
// A private API or a synthetic feed can be built with other regions.
const REGIONS = {
  global: { short: "NA · EUW · SG", long: "North America, EU West and Singapore (SG2)" },
  na1: { short: "NA", long: "North America" },
  euw1: { short: "EUW", long: "EU West" },
  sg2: { short: "Singapore", long: "Singapore (SG2)" },
  kr: { short: "KR", long: "Korea" },
};

function SampleTime({ lastMatch, published }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const stamp = lastMatch || published;
  if (!stamp || !Number.isFinite(stamp)) return null;
  const label = lastMatch ? "Latest Match" : "Published";
  // Allow a daily collection and its catch-up run before flagging age.
  const stale = now - stamp * 1000 >= 36 * 3600000;
  const timestamp = exactTime(stamp);
  return <span className={stale ? "historical" : ""} title={`${label} · ${timestamp}${stale ? " · Older sample" : ""}`}>
    {stale ? <AlertTriangle size={14} aria-label="Older sample" /> : <Clock3 size={14} aria-hidden />}
    <time dateTime={new Date(stamp * 1000).toISOString()}>{label} {timeAgo(stamp)}</time>
  </span>;
}

function PageHero({ tab, page, stats, setNumber, patch, demo, region }) {
  const showSample = stats && !["trends", "augments"].includes(tab);
  return (
    <header className="page-hero" data-set={setNumber} data-page={tab}>
      <div key={tab} className="hero-copy">
        <p className="hero-set">
          {demo && <>Demo Data<span className="diamond" /></>}
          <span className="set-label">{setNumber ? `Set ${setNumber}` : "Teamfight Tactics"}</span>
          {SETS[setNumber] && <span className="set-name">{SETS[setNumber]}</span>}
        </p>
        <h1 id="page-title">{page.title}</h1>
        {showSample ? (
          <div className="dataset-line">
            {patch && <span title={stats.patch_source === "calendar" ? "Patch estimated from match dates" : undefined}>
              <Layers size={14} />Patch {patch}
            </span>}
            <span><Database size={14} />{stats.sample_size.toLocaleString("en-US")} Boards</span>
            {region && <span title={region.long}><Globe2 size={14} aria-hidden />{region.short}</span>}
            <SampleTime lastMatch={stats.last_match_at} published={stats.generated_at} />
          </div>
        ) : <p className="hero-description">{tab === "review" && staticMode
          ? "Track your placements against ranked players on the same comps." : page.description}</p>}
      </div>
    </header>
  );
}

function LoadingBoards({ tab }) {
  return <div className="loading-boards" role="status">
    <span className="loading-caption">Loading Ranked Boards…</span>
    {tab === "comps" && <div aria-hidden="true" className="loading-lineups">
      {[0, 1, 2, 3].map(i => <div key={i}>
        <span /><b />
        <div>{Array.from({ length: 9 }, (_, j) => <i key={j} />)}</div>
        <b />
      </div>)}
    </div>}
  </div>;
}

function Guide({ onClose, stats, label, region }) {
  const tiers = Object.keys(stats?.population?.tiers || {}).sort()
    .map((t) => t.charAt(0) + t.slice(1).toLowerCase()).join(" and ");
  return (
    <Dialog title="How HexCall Works" onClose={onClose}>
      <section className="guide">
        <h3>Reading the Rankings</h3>
        <p>Average placement runs from 1st to 8th. Lower is better. Top 4 and win rate show how often a board finished in the top four or took first. Play rate is its share of the sample.</p>
        <p>Green marks stronger results, yellow is close to an even lobby and red marks weaker results. For Play Rate, deeper orange means the comp appears more often.</p>
        <p>Rankings use final boards. A player who aimed for a comp but never reached it doesn’t count towards that comp’s win rate. This can make a rare Level 10 board look easier to win with than it is.</p>
        <p>Tiers rank comps by average placement within the selected sample. S covers roughly the top 10%. Category filters describe results in that sample. Smaller samples can move more from game to game.</p>
        <p>Quick Start marks the lineup from a real match as a ranked example. Other lineups, stage timings and starting hexes are suggestions. Choose a level to view a lineup. Tap the chart beside the heading to see the levels where players finished.</p>
        <h3>Choosing Units and Items</h3>
        <p>Open Units &amp; Items in a comp to see frequent partners and their most common star levels. Pick an item to compare holders. Item counts include duplicate copies. Carousel Priority ranks the components used in the carry’s most frequent items.</p>
        <h3>Reading a Champion</h3>
        <p>Hover over a lineup portrait to see the champion’s class, origin and role. Click or tap to keep the card open. With a keyboard, tab to a lineup and use the left and right arrows to explore it.</p>
        <p>Base stats describe a one-star champion before items. Ranked results cover all boards containing that champion in the selected sample. Gold stars in Quick Start mark champions that reached three stars more than half the time in this comp. Items in This Comp shows a recorded combination for that comp. Ranked Build shows an example from the wider sample.</p>
        <h3>Building a Team</h3>
        <p>Open a comp for its units, items and positioning. Coloured portrait borders show cost when available. The crown marks the carry. The overlapping squares copy the sampled lineup. Use Copy Board Code to import the champions you are currently viewing. The codes include champions only. The chain icon copies a link to the guide with the same ranked sample. Use Show Hidden to restore a comp you hid.</p>
        <p>Build Advisor combines the Item Planner and comp matches. Choose components to compare recipes, or search for a finished item. Select a recipe to see its holders and what would be left over. Use Components moves it to Built Items. Undo restores your previous inventory, recipe, search and comp selection.</p>
        <p>Ready recipes with a reported holder come first. All Comps sorts these by average placement. Choose a comp to prioritise its carry, then other holders in that lineup, by number of copies. Select an item in a match to see the holder data. Comp placements cover all sampled boards and don’t measure an augment’s effect.</p>
        <p>Why This Pick explains the selected build. Check Risks for contested units or item gaps, then Pivot for a transfer example. Where available, AI Brief selects a short summary from the same build facts. {staticMode ? "It runs on your device with an installed browser model." : "It sends those facts to the configured model when you ask."}</p>
        <h3>Post-Game Coaching</h3>
        <p>In Match Review, log a comp and placement. Add optional details to tailor the advice. Personal patterns use up to ten games ending with the match you select. Ranked comparisons use the sample selected above. A final board can suggest a practice goal, but it can’t tell us what caused a loss.</p>
        <p>Practice This starts a three-game goal. When you log another match, answer the optional check-in. Only Yes or No counts towards the three games. Your journal stays in this browser.</p>
        <h3>Item Flexibility</h3>
        <p>Most Flexible ranks recipes by how many comps have a reported holder in their sampled lineup. Add four or more components to compare combinations. Each pivot count shows how many other comps with a different roster can fit the full set.</p>
        <p>View Pivots shows which items stay on champions you keep and which can move to a new holder. Choose Fewest Changes to minimise additions and drops, or New Carry to move away from a contested carry. In a guide, Reuse Items checks the carry’s recorded build.</p>
        <h3>Data Coverage</h3>
        {stats && <p>{label} · {stats.sample_size.toLocaleString()} boards.
          {region && ` Coverage includes ${region.long}.`}
          {tiers && ` The crawler starts from the ${tiers} ladders. The All Ranks option includes other players in those lobbies.`}
          {stats.last_match_at && ` Latest ranked match on ${exactTime(stats.last_match_at)}.`}
          {stats.patch_source === "calendar" && " Patch labels are estimated from Riot’s release calendar."}</p>}
        <p>An amber timestamp marks a sample at least 36 hours old. Trends uses its own date range. HexCall reads published data and never accesses your live game.</p>
      </section>
    </Dialog>
  );
}

export default function App() {
  const [pendingComp, setPendingComp] = useState(sharedComp);
  const [missingComp, setMissingComp] = useState(false);
  const { manifest, stats, sliceId, busy, failed, refresh } = useStatsFeed(pendingComp?.sliceId);
  const version = manifest && (manifest.generated_at || "current");
  const items = useCatalog("item-meta", version);
  const inventory = useInventory(stats, items.data);
  const champions = useCatalog("champion-meta", version);
  const augments = useCatalog("augment-meta", version);
  const traits = useCatalog("trait-meta", version);
  const { visit, leave, link, mountKey } = useBrowseHistory(currentPage(), sliceId);
  const tab = visit.page;
  const [searchOpen, setSearchOpen] = useState(false);
  const [guideCode, setGuideCode] = useState();
  const [openComp, setOpenComp] = useState(null);
  const [focusMode, setFocusMode] = useState(() => {
    try { return localStorage.getItem("hexcall:compact") === "1"; } catch { return false; }
  });
  function toggleFocus() {
    setFocusMode(!focusMode);
    try { localStorage.setItem("hexcall:compact", focusMode ? "0" : "1"); } catch { /* session only */ }
  }
  const [showInfo, setShowInfo] = useState(false);
  const [compactNav, setCompactNav] = useState(() => {
    try {
      const saved = localStorage.getItem("hexcall:sidebar");
      if (saved) return saved === "compact";
    } catch { /* Private browsing can disable storage. */ }
    return window.matchMedia("(min-width: 901px) and (max-width: 1180px)").matches;
  });
  function toggleNav() {
    setCompactNav(!compactNav);
    try { localStorage.setItem("hexcall:sidebar", compactNav ? "full" : "compact"); } catch { /* Session only. */ }
  }
  const mainRef = useRef(null);
  const page = pageFor(tab);
  const setNumber = stats?.tft_set || manifest?.tft_set;
  const patch = stats?.patch_label || stats?.patch;
  const label = sampleLabel(manifest?.slices.find((s) => s.id === sliceId)?.label);
  const platform = sliceId?.split("-")[0];
  const region = manifest?.is_synthetic || (platform === "global" && !staticMode) ? null : REGIONS[platform];
  const comp = openComp && stats?.comps[openComp.sig];
  const catalogs = {
    itemMeta: items.data, championMeta: champions.data,
    augmentMeta: augments.data, traitMeta: traits.data,
  };
  const source = { apiBase, staticMode, sliceId };
  const retryFeed = () => refresh(pendingComp?.sliceId || sliceId);
  const failedCatalogs = [items, champions, augments, traits].filter((c) => c.failed);

  function changeComp(next) {
    setGuideCode(undefined);
    clearCompLink();
    setPendingComp(null);
    setMissingComp(false);
    // Give locally opened guides one history entry. Back restores the same page,
    // filters, item selection and scroll position without a hash navigation.
    if (next) {
      const { sig, name, initialItem, initialHolder, initialLevel, initialPlan, initialPane } = next;
      const state = { hexcallVisit: visit.key, hexcallGuide: { sig, name, initialItem, initialHolder, initialLevel, initialPlan, initialPane }, sliceId };
      if (window.history.state?.hexcallGuide) window.history.replaceState(state, "");
      else window.history.pushState(state, "");
      setOpenComp(state.hexcallGuide);
    } else {
      setOpenComp(null);
      if (window.history.state?.hexcallGuide) window.history.back();
    }
  }

  useEffect(() => {
    function shortcut(event) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
      if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")
          || (staticMode && !typing && event.key === "/")) {
        if (document.querySelector("dialog[open]:not(.site-search)")) return;
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    function onRoute(event) {
      leave(currentPage(), event.oldURL);
      setPendingComp(sharedComp());
      setMissingComp(false);
      setSearchOpen(false);
      setOpenComp(window.history.state?.sliceId === sliceId ? window.history.state?.hexcallGuide : null);
      setShowInfo(false);
      mainRef.current?.focus({ preventScroll: true });
    }
    function onHistory(e) {
      setGuideCode(undefined);
      setOpenComp(e.state?.sliceId === sliceId ? e.state?.hexcallGuide : null);
    }
    window.addEventListener("popstate", onHistory);
    window.addEventListener("hashchange", onRoute);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("popstate", onHistory);
      window.removeEventListener("hashchange", onRoute);
      window.removeEventListener("keydown", shortcut);
    };
  }, [leave, sliceId]);
  useEffect(() => { setOpenComp(null); }, [setNumber, sliceId]);
  useEffect(() => {
    if (!pendingComp || busy || failed || !stats) return;
    const { sig, sliceId: requested } = pendingComp;
    if (sliceId !== requested && manifest.slices.some((s) => s.id === requested)) {
      refresh(requested);
      return;
    }
    setPendingComp(null);
    if (sliceId === requested && Object.hasOwn(stats.comps, sig)) {
      setOpenComp({ sig, name: stats.comp_names?.[sig] || sig });
    } else {
      clearCompLink();
      setMissingComp(true);
    }
  }, [pendingComp, busy, failed, stats, manifest, sliceId, refresh]);
  useEffect(() => { document.title = page.title + " · HexCall"; }, [page]);

  return (
    <FocusProvider>
    <PairingProvider stats={stats} {...catalogs}>
    <ChampionProvider stats={stats} sliceId={sliceId} {...catalogs}>
      <button className="skip-nav" onClick={() => mainRef.current?.focus()}>Skip to Page Content</button>
      <header className="site-header" data-compact={compactNav || focusMode} data-refreshing={busy && !!stats}>
        <div className="header-inner">
          <div className="brand">
            <a href="#/comps" className="wordmark" aria-label="HexCall home">
              <img src={`${import.meta.env.BASE_URL}hexcall.svg`} width="32" height="36" alt="" />
              <span>Hex<b>Call</b></span>
            </a>
            {!focusMode && <button className="icon-btn rail-toggle" aria-controls="main-nav" aria-expanded={!compactNav}
                    aria-label={compactNav ? "Expand Sidebar" : "Collapse Sidebar"}
                    title={compactNav ? "Expand Sidebar" : "Collapse Sidebar"} onClick={toggleNav}>
              {compactNav ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>}
          </div>
          <button className="jump-trigger" onClick={() => setSearchOpen(true)} aria-haspopup="dialog" aria-label="Search HexCall">
            <Search size={17} /><span>Search Comps, Items, Champions…</span><span className="search-short">Search</span>
            <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"} K</kbd>
          </button>
          <div className="header-tools">
            <button className="icon-btn compact-toggle" aria-label="Compact Mode" aria-pressed={focusMode}
                    onClick={toggleFocus} title={focusMode ? "Exit Compact Mode" : "Compact Mode for In-Game Use"}>
              <Monitor size={17} /><span>Compact</span>
            </button>
            {manifest && <label className="sample-select">
              <Globe2 size={16} />
              <span aria-hidden="true">{{"global-all": "Global", "global-apex": "Apex", "sg2-all": "SEA"}[sliceId] || sliceId?.split("-")[0].toUpperCase()}</span>
              <select aria-label="Ranked Match Sample" value={sliceId}
                      onChange={(e) => { changeComp(null); refresh(e.target.value); }}>
                {manifest.slices.map((s) => <option key={s.id} value={s.id}>{sampleLabel(s.label)}</option>)}
              </select>
              <ChevronDown size={14} />
            </label>}
            <button className="icon-btn" onClick={retryFeed} disabled={busy} title="Refresh Data" aria-label="Refresh Data">
              <RefreshCw size={17} className={busy ? "animate-spin" : ""} />
            </button>
          </div>
        </div>
      </header>

      <div className="workspace-shell" data-compact={compactNav || focusMode} data-focus={focusMode}>
        <Navigation active={tab} link={link} count={inventory.items.length} onInfo={() => setShowInfo(true)}
                    compact={focusMode} onCompact={toggleFocus} busy={busy} onRefresh={retryFeed} />
        <div className="content-wrap">
          <main ref={mainRef} tabIndex={-1} aria-labelledby="page-title" className="page-content">
            <PageHero demo={manifest?.is_synthetic} {...{ tab, page, stats, setNumber, patch, region }} />
            {missingComp && <div role="status" className="feed-message">
              <AlertTriangle size={18} />The shared comp is unavailable in the latest rankings.
              <button onClick={() => setMissingComp(false)}>Dismiss</button>
            </div>}
            {failed && <div role="alert" className="feed-message">
              <WifiOff size={18} />
              {stats ? "Refresh failed. Showing the previous sample." : "Ranked data is unavailable. Check your connection and try again."}
              <button onClick={retryFeed}>Retry</button>
            </div>}
            {busy && !stats && <LoadingBoards tab={tab} />}
            {busy && stats && <span role="status" className="sr-only">Refreshing ranked data…</span>}
            {failedCatalogs.length > 0 && <div role="alert" className="feed-message">
              <AlertTriangle size={18} />Some reference data couldn’t load.
              <button onClick={() => failedCatalogs.forEach((c) => c.retry())}>Retry</button>
            </div>}
            {stats && <ListingVisit key={setNumber + ":" + mountKey} visit={visit}>
              {tab === "comps" && <CompsTab stats={stats} {...catalogs} {...source} version={version} onOpenComp={changeComp} />}
              {tab === "advisor" && <Advisor inventory={inventory} stats={stats} {...catalogs} onOpenComp={changeComp}
                                             catalogLoading={augments.loading} onRetry={augments.retry}
                                             itemsLoading={items.loading} retryItems={items.retry} />}
              {tab === "augments" && <AugmentsTab {...catalogs} catalogLoading={augments.loading} onRetry={augments.retry} />}
              {tab === "champions" && <ChampionsTab stats={stats} {...catalogs} />}
              {tab === "items" && <ItemsTab stats={stats} {...catalogs} />}
              {tab === "traits" && <TraitsTab stats={stats} {...catalogs} />}
              {tab === "trends" && <TrendsTab stats={stats} {...source} traitMeta={traits.data} itemMeta={items.data} />}
              {tab === "review" && <Review stats={stats} {...source} {...catalogs} onOpenComp={changeComp} />}
            </ListingVisit>}
          </main>
          <footer className="site-footer">
            <p>HexCall isn't endorsed by Riot Games and doesn't reflect the views or opinions of
              Riot Games or anyone officially involved in producing or managing Riot Games
              properties. Riot Games and all associated properties are trademarks or registered
              trademarks of Riot Games, Inc. Match data comes from the Riot Games API.
              Art and icons come from Riot Games, Data Dragon and Community Dragon.</p>
            <nav>
              <a href={`${import.meta.env.BASE_URL}privacy.html`}>Privacy</a>
              <a href={`${import.meta.env.BASE_URL}terms.html`}>Terms</a>
              <a href="https://github.com/buinguyenbaokhanh/hexcall">GitHub</a>
            </nav>
          </footer>
        </div>
      </div>

      {!staticMode && stats && <ChatDock key={sliceId + ":" + version} {...source} datasetLabel={`Set ${setNumber} · Patch ${patch}`} tabLabel={page.navLabel || page.title} />}
      {searchOpen && <SiteSearch onOpenComp={changeComp} onClose={() => setSearchOpen(false)} stats={stats || {}} {...catalogs} />}
      {comp && <Dialog title={<CompName comp={comp} name={openComp.name} />} onClose={() => changeComp(null)} wide
                       actions={<CompCopyActions linkOnly={guideCode === null} comp={{ ...comp, lineup_code:guideCode ?? comp.lineup_code, sig: openComp.sig, name: openComp.name }} sliceId={sliceId} compact />}>
        <CompBuild onCode={setGuideCode} key={openComp.sig} initialLevel={openComp.initialLevel} initialPlan={openComp.initialPlan} initialPane={openComp.initialPane}
                   initialItem={openComp.initialItem} initialHolder={openComp.initialHolder} {...source} {...catalogs} comp={{ ...comp, sig: openComp.sig, name: openComp.name }}
                   stats={stats} onOpenComp={changeComp} version={version} slug={stats.comp_slugs?.[openComp.sig]}
                   selectedAugments={[]} augmentNames={stats.augment_names} augmentIcons={stats.augment_icons}
                   compPairs={(stats.augment_comp_pairs || []).filter((p) => p.comp === openComp.sig)}
                   baseline={stats.baseline_placement} />
      </Dialog>}
      {showInfo && <Guide onClose={() => setShowInfo(false)} stats={stats} label={label} region={region} />}
    </ChampionProvider>
    </PairingProvider>
    </FocusProvider>
  );
}
