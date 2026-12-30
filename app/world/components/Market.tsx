"use client";

import { useState } from "react";
import { Lock, Minus, Plus } from "lucide-react";
import { Button, CardGroup, ChipGroup, ProgressBar } from "@/app/components/aloft/ui";
import type { WorldEngine, WorldPaid, WorldProgress } from "@/lib/world/contracts";
import { isFree, MARKET, maxQuantityOf, type MarketItem } from "@/lib/world/market/catalog";
import { JOBS } from "@/lib/world/story/jobs";
import { SIDE_QUESTS } from "@/lib/world/story/sidequests";
import type { Job } from "@/lib/world/story/types";
import { useWorld } from "../useWorld";
import { Art, cottageNeeds, Pixel } from "./Art";
import { Candle, goodsChanged } from "./Candle";
import { Fitting } from "./Fitting";
import { PREVIEWS } from "./previews";
import { Sheet } from "./kit";
import { count, itemName, paidLines, tasksWith, useAction, type Words } from "./story";
import { daysLeft } from "./StoryCard";
import styles from "../story.module.css";

/** The shelves, in order. Each holds whatever the catalogue has in its groups, and one with nothing on it is not shown. */
const SHELVES: readonly { id: string; label: string; groups: readonly string[] }[] = [
  { id: "studies", label: "For your studies", groups: ["studies"] },
  { id: "materials", label: "Materials", groups: ["materials"] },
  { id: "building", label: "Tools and blocks", groups: ["tools", "blocks"] },
  { id: "plans", label: "Plans and furniture", groups: ["designs", "furniture"] },
  { id: "clothes", label: "Clothes", groups: ["clothes"] },
  { id: "flight", label: "Gliders and trails", groups: ["flight"] },
  { id: "pet", label: "Pet", groups: ["pet"] },
  { id: "quests", label: "Side quests", groups: ["quests"] },
  { id: "jobs", label: "Jobs", groups: [] },
];
const stocked = (catalogue: readonly MarketItem[]) =>
  SHELVES.filter((shelf) => !shelf.groups.length || catalogue.some((item) => shelf.groups.includes(item.group)));

/** How many of a supply are in stock. Null for anything else. */
const held = (progress: WorldProgress, item: MarketItem): number | null => (item.gives.supply ? progress.stock?.[item.gives.supply] ?? 0 : null);
/** Where to find a thing that is bought once, after it is. */
const kept: Partial<Record<string, string>> = {
  tools: "Ready in Build Mode.", blocks: "In Build Mode, with the other blocks.", designs: "Ready in Build Mode.", furniture: "Ready in Build Mode.",
  clothes: "In your Locker.", flight: "In your Locker.", pet: "In your Locker.", studies: "Yours to keep.",
};

/** Each level pays this much times its number, which is where most Sylph comes from. */
const nextPay = (level: number) => 300 * (level + 1);

interface MarketProps {
  engine: WorldEngine;
  playerName: string;
  /** Open on this thing, when a link asked for it. */
  item?: string | null;
  onClose: () => void;
  onPaid: (title: string, paid: WorldPaid) => void;
}

export function Market({ engine, playerName, item: asked, onClose, onPaid }: MarketProps) {
  const progress = useWorld(engine, (s) => s.story);
  const shelves = stocked(MARKET);
  const [first] = useState(() => {
    const wanted = asked ? MARKET.find((entry) => entry.sku === asked) : undefined;
    const home = wanted && shelves.find((shelf) => shelf.groups.includes(wanted.group));
    return home ? { group: home.id, picks: { [home.id]: wanted.sku } } : { group: shelves[0].id, picks: {} };
  });
  const [group, setGroup] = useState(first.group);
  const [picks, setPicks] = useState<Record<string, string>>(first.picks);
  const shelf = shelves.find((entry) => entry.id === group)!;
  const items = MARKET.filter((item) => shelf.groups.includes(item.group));
  const running = progress.job?.id;
  const ids = group === "jobs" ? JOBS.map((job) => job.id) : items.map((item) => item.sku);
  const chosen = ids.includes(picks[group]) ? picks[group] : group === "jobs" && running ? running : ids[0];
  const item = items.find((entry) => entry.sku === chosen);
  const job = group === "jobs" ? JOBS.find((entry) => entry.id === chosen) : undefined;
  const pick = (id: string) => setPicks({ ...picks, [group]: id });

  return (
    <Sheet title="Market" side="right" wide onClose={onClose} className={styles.market}>
      <div className={styles.purse}>
        <span className={styles.coin}><Pixel name="sylph" /></span>
        <p><b data-instrument aria-live="polite">{count(progress.sylph)}</b> Sylph</p>
        <small>Level <span data-instrument>{progress.level}</span> pays for itself: the next one brings <span data-instrument>{count(nextPay(progress.level))}</span>.</small>
      </div>
      <ChipGroup className={styles.groups} label="Shelf" value={group} options={shelves.map((entry) => ({ value: entry.id, label: entry.label }))} onChange={setGroup} />
      <div className={styles.shop}>
        <div className={styles.shelf}>
          {group === "jobs" ? (
            <CardGroup className={styles.wares} label="Jobs" value={chosen} onChange={pick}
              options={JOBS.map((entry) => ({ value: entry.id, label: entry.title }))}
              render={(option) => {
                const entry = JOBS.find((found) => found.id === option.value)!;
                return (
                  <>
                    <span className={styles.picture}><Art sku={`job:${entry.id}`} /></span>
                    <span className={styles.wareName}>{entry.title}</span>
                    <span className={styles.price}>
                      {running === entry.id ? <em>Yours now</em> : progress.level < entry.level ? <><Lock size={12} aria-hidden="true" />Level <span data-instrument>{entry.level}</span></>
                        : <>Pays <span data-instrument>{count(entry.reward.sylph)}</span></>}
                    </span>
                  </>
                );
              }} />
          ) : (
            <CardGroup className={styles.wares} label={shelf.label} value={chosen} onChange={pick}
              options={items.map((entry) => ({ value: entry.sku, label: entry.name }))}
              render={(option) => {
                const entry = items.find((found) => found.sku === option.value)!;
                return (
                  <>
                    <span className={styles.picture} data-dim={progress.level < entry.level || undefined}><Art sku={entry.sku} /></span>
                    <span className={styles.wareName}>{entry.name}</span>
                    <Price item={entry} progress={progress} />
                  </>
                );
              }} />
          )}
        </div>
        <div className={styles.detail}>
          {item ? <Goods key={item.sku} engine={engine} item={item} progress={progress} playerName={playerName} onPaid={onPaid} /> : null}
          {job ? <JobTerms key={job.id} engine={engine} job={job} progress={progress} playerName={playerName} onPaid={onPaid} /> : null}
        </div>
      </div>
    </Sheet>
  );
}

const owns = (progress: WorldProgress, item: MarketItem) => item.once && (isFree(item.sku) || progress.owned.includes(item.sku) || progress.questsDone.includes(item.sku.slice(6)));

function Price({ item, progress }: { item: MarketItem; progress: WorldProgress }) {
  if (owns(progress, item)) return <span className={styles.price}><em>Owned</em></span>;
  const have = held(progress, item);
  if (progress.level < item.level) return <span className={styles.price}><Lock size={12} aria-hidden="true" />Level <span data-instrument>{item.level}</span></span>;
  return (
    <span className={styles.price} data-short={item.price > progress.sylph || undefined}>
      <span className={styles.coin}><Pixel name="sylph" /></span><span data-instrument>{count(item.price)}</span>
      {have ? <em>You have <span data-instrument>{have}</span></em> : null}
    </span>
  );
}

function Shortfall({ price, progress }: { price: number; progress: WorldProgress }) {
  return (
    <p className={styles.short}>
      You need <span data-instrument>{count(price - progress.sylph)}</span> more Sylph. Level <span data-instrument>{progress.level + 1}</span> pays{" "}
      <span data-instrument>{count(nextPay(progress.level))}</span>.
    </p>
  );
}

function Goods({ engine, item, progress, playerName, onPaid }: { engine: WorldEngine; item: MarketItem; progress: WorldProgress; playerName: string; onPaid: MarketProps["onPaid"] }) {
  const busy = useWorld(engine, (s) => s.busy);
  const allowance = useWorld(engine, (s) => s.bag);
  const [quantity, setQuantity] = useState(1);
  const [bought, setBought] = useState("");
  const action = useAction();
  const material = item.group === "materials" ? (item.sku.slice(9) as "earth" | "timber" | "stone" | "lumen") : null;

  const quest = item.group === "quests" ? SIDE_QUESTS.find((entry) => `quest:${entry.id}` === item.sku) : undefined;
  const owned = owns(progress, item);
  const have = held(progress, item);
  const most = maxQuantityOf(item) - (have ?? 0);
  const full = have !== null && most <= 0;
  const many = material || have !== null;
  const amount = many ? Math.max(1, Math.min(quantity, most)) : 1;
  const total = item.price * amount;
  const gets = material ? (item.gives.bag![material] ?? 0) * amount : 0;

  const buy = async () => {
    setBought("");
    const result = await action.run("buy", () => engine.buy(item.sku, amount));
    if (!result) return;
    goodsChanged();
    setBought(`${material ? `${count(gets)} ${material}` : amount > 1 ? `${amount} of ${item.name}` : item.name} is yours. ${count(total)} Sylph spent.`);
  };

  return (
    <>
      {PREVIEWS[item.sku] || !["clothes", "flight", "pet"].includes(item.group) ? <span className={styles.preview}>{PREVIEWS[item.sku] ?? <Art sku={item.sku} />}</span>
        : <span className={styles.preview} data-fitting=""><Fitting engine={engine} sku={item.sku} /></span>}
      <h3>{item.name}</h3>
      <p>{item.about}</p>
      {item.where ? <p className={styles.where}><b>Where you use it</b>{item.where}</p> : null}
      {have !== null ? <p className={styles.hint}>You have <span data-instrument>{have}</span> of <span data-instrument>{maxQuantityOf(item)}</span>.</p> : null}
      {item.sku === "good:candle" ? <Candle engine={engine} /> : null}
      {have !== null && most > 1 ? (
        <div className={styles.stepper} role="group" aria-label="How many">
          <Button aria-label="Fewer" disabled={amount <= 1} onClick={() => setQuantity(amount - 1)} icon={<Minus aria-hidden="true" />} />
          <span aria-live="polite"><b data-instrument>{amount}</b> to buy</span>
          <Button aria-label="More" disabled={amount >= most} onClick={() => setQuantity(amount + 1)} icon={<Plus aria-hidden="true" />} />
        </div>
      ) : null}
      {material ? (
        <>
          <dl className={styles.facts}>
            <div><dt>You have</dt><dd data-instrument>{count(allowance[material])}</dd></div>
            <div><dt>The cottage takes</dt><dd data-instrument>{count(cottageNeeds(material))}</dd></div>
          </dl>
          <div className={styles.stepper} role="group" aria-label="How many">
            <Button aria-label="Fewer" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)} icon={<Minus aria-hidden="true" />} />
            <span aria-live="polite"><b data-instrument>{count(gets)}</b> {material}</span>
            <Button aria-label="More" disabled={quantity >= maxQuantityOf(item)} onClick={() => setQuantity(quantity + 1)} icon={<Plus aria-hidden="true" />} />
          </div>
        </>
      ) : null}
      {quest ? <Quest engine={engine} quest={quest} progress={progress} words={{ name: playerName, pet: "", promise: "" }} onPaid={onPaid} /> : null}
      {owned && kept[item.group] ? <p className={styles.hint}>{kept[item.group]}</p> : null}
      {!owned && (item.group === "designs" || item.group === "furniture" || item.group === "blocks") ? <p className={styles.hint}>Bought once. Building with it still takes materials.</p> : null}
      {full ? <p className={styles.hint}>That is all you can keep for now.</p> : null}
      {owned || full ? null : progress.level < item.level ? (
        <p className={styles.short}><Lock size={14} aria-hidden="true" /> Sold from level <span data-instrument>{item.level}</span>. You are level <span data-instrument>{progress.level}</span>.</p>
      ) : (
        <>
          {total > progress.sylph ? <Shortfall price={total} progress={progress} /> : null}
          <Button variant="emphasis" className={styles.buy} disabled={busy || action.pending !== null || total > progress.sylph} onClick={buy}>
            {action.pending === "buy" ? "Buying…" : `Buy for ${count(total)} Sylph`}
          </Button>
        </>
      )}
      <p className={styles.done} role="status">{bought}</p>
      {action.errorFor("buy") ? <p className={styles.error} role="alert">{action.errorFor("buy")}</p> : null}
    </>
  );
}

function Quest({ engine, quest, progress, words, onPaid }: {
  engine: WorldEngine; quest: (typeof SIDE_QUESTS)[number]; progress: WorldProgress; words: Words; onPaid: MarketProps["onPaid"];
}) {
  const busy = useWorld(engine, (s) => s.busy);
  const action = useAction();
  const under = progress.quests.find((entry) => entry.id === quest.id);
  const done = progress.questsDone.includes(quest.id);
  const finish = async () => {
    const result = await action.run("finish", () => engine.finishQuest(quest.id));
    if (result?.paid) onPaid(quest.title, result.paid);
  };
  if (done) return <blockquote className={styles.ending}>{quest.end}</blockquote>;
  return (
    <>
      {under ? <p>{quest.begin}</p> : null}
      <ul className={styles.asks}>
        {tasksWith(quest.tasks, under?.tasks ?? [], words).map((task) => (
          <li key={task.id}>{under ? <ProgressBar label={`${task.label}: ${task.amount}`} value={task.have / task.need} /> : task.label}</li>
        ))}
      </ul>
      {under ? (
        <>
          <Button variant="emphasis" className={styles.buy} disabled={!under.ready || busy || action.pending !== null} onClick={finish}>
            {under.ready ? "Finish it" : "Still under way"}
          </Button>
          {action.errorFor("finish") ? <p className={styles.error} role="alert">{action.errorFor("finish")}</p> : null}
        </>
      ) : <p className={styles.hint}>Study counts from the day you start.</p>}
    </>
  );
}

function JobTerms({ engine, job, progress, playerName, onPaid }: { engine: WorldEngine; job: Job; progress: WorldProgress; playerName: string; onPaid: MarketProps["onPaid"] }) {
  const busy = useWorld(engine, (s) => s.busy);
  const action = useAction();
  const [leaving, setLeaving] = useState(false);
  const [left, setLeft] = useState(false);
  const mine = progress.job?.id === job.id ? progress.job : null;
  const other = !mine && progress.job ? JOBS.find((entry) => entry.id === progress.job!.id) : null;
  const tasks = tasksWith(job.tasks, mine?.tasks ?? [], { name: playerName, pet: "", promise: "" });
  const waiting = busy || action.pending !== null;
  const pays = paidLines({ xp: job.reward.xp, sylph: job.reward.sylph, bag: job.reward.bag ?? {}, items: [], levelsGained: 0, didRankUp: false });

  const hand = async () => {
    const result = await action.run("job", () => engine.finishJob());
    if (result?.paid) onPaid(job.title, result.paid);
  };
  const giveUp = async () => {
    if (await action.run("job", () => engine.leaveJob())) {
      setLeaving(false);
      setLeft(true);
    }
  };

  return (
    <>
      <span className={styles.preview}><Art sku={`job:${job.id}`} /></span>
      <h3>{job.title}</h3>
      <p>{mine?.ready ? job.done : job.about}</p>
      {mine ? (
        <>
          <p className={styles.timeLeft}>{mine.ready ? "Ready to hand in" : mine.late ? "Time is up" : daysLeft(mine.dueAt)}</p>
          <ul className={styles.asks}>
            {tasks.map((task) => <li key={task.id}><ProgressBar label={`${task.label}: ${task.amount}`} value={task.have / task.need} /></li>)}
          </ul>
        </>
      ) : (
        <ul className={styles.terms}>
          {tasks.map((task) => <li key={task.id}>{task.label} within <span data-instrument>{job.within}</span> days.</li>)}
          <li>You leave a deposit of <span data-instrument>{count(job.deposit)}</span> Sylph and get it back when you finish.</li>
          <li>If you miss it, the deposit is lost. Nothing else happens.</li>
        </ul>
      )}
      <dl className={styles.facts}>
        {pays.map((line) => <div key={line.label}><dt>{line.label}</dt><dd data-instrument>{line.value}</dd></div>)}
      </dl>
      {mine ? (
        <>
          {mine.late ? null : <Button variant="emphasis" className={styles.buy} disabled={!mine.ready || waiting} onClick={hand}>Hand it in</Button>}
          {leaving ? (
            <div className={styles.confirm} role="group" aria-label="Give up the job">
              <p>Give it up? The deposit of <span data-instrument>{count(job.deposit)}</span> Sylph is not returned.</p>
              <Button size="small" variant="solid" disabled={waiting} onClick={giveUp}>Yes, give it up</Button>
              <Button size="small" variant="ghost" onClick={() => setLeaving(false)}>Keep it</Button>
            </div>
          ) : <Button size="small" variant="ghost" onClick={() => setLeaving(true)}>Give up the job</Button>}
        </>
      ) : other ? (
        <p className={styles.short}>You can hold one job at a time. Yours is {other.title}.</p>
      ) : progress.level < job.level ? (
        <p className={styles.short}><Lock size={14} aria-hidden="true" /> Offered from level <span data-instrument>{job.level}</span>. You are level <span data-instrument>{progress.level}</span>.</p>
      ) : (
        <>
          {job.deposit > progress.sylph ? <Shortfall price={job.deposit} progress={progress} /> : null}
          <Button variant="emphasis" className={styles.buy} disabled={waiting || job.deposit > progress.sylph} onClick={() => action.run("job", () => engine.takeJob(job.id))}>
            {action.pending ? "One moment…" : `Take it for ${count(job.deposit)} Sylph`}
          </Button>
        </>
      )}
      <p className={styles.done} role="status">{left ? "Given up. The board is yours to choose from again." : ""}</p>
      {action.errorFor("job") ? <p className={styles.error} role="alert">{action.errorFor("job")}</p> : null}
    </>
  );
}
