<script lang="ts">
  import { onMount } from 'svelte';
  import { RULES, SUBSTANCES, substanceById } from '../lib/domain/data.ts';
  import { nextDose, reasonText } from '../lib/domain/schedule.ts';
  import type { DoseEvent, SubstanceId } from '../lib/domain/types.ts';
  import { arcPath, clockAngle, dayPrefix, headline, polar, ringFor } from '../lib/clock.ts';
  import { formatDuration, formatTime } from '../lib/format.ts';

  /**
   * Hodiny: ručička ukazuje teď, barevný oblouk na kruhu každé látky vede do chvíle,
   * kdy ji lze znovu podat. Vlastní tikání, takže stačí předat podané dávky a váhu.
   */
  let {
    doses,
    weightKg,
    name,
    href,
    compact = false,
  }: {
    doses: DoseEvent[];
    weightKg: number;
    /** Jméno dítěte (v kompaktní variantě). */
    name?: string;
    /** Odkaz na deník (v kompaktní variantě). */
    href?: string;
    compact?: boolean;
  } = $props();

  let now = $state(Date.now());

  onMount(() => {
    const tick = () => (now = Date.now());
    const timer = setInterval(tick, 30_000);
    // Telefon v kapse pozastaví časovače; po otevření hned ukázat aktuální stav.
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  });

  const COLOR: Record<SubstanceId, string> = { paracetamol: 'para', ibuprofen: 'ibu' };

  const C = 130;
  const WIDTH = 13;
  const RADII = [104, 84];
  const innerEdge = RADII[RADII.length - 1]! - WIDTH / 2;

  const rows = $derived(
    SUBSTANCES.map((s, i) => {
      const advice = nextDose(s, doses, weightKg, RULES, now);
      const allowed = weightKg >= s.minWeightKg;
      return {
        substance: s,
        advice,
        allowed,
        r: RADII[i] ?? RADII[RADII.length - 1]!,
        color: COLOR[s.id],
        ring: allowed ? ringFor(now, advice.availableAt) : ({ kind: 'ready' } as const),
        daily: advice.blockedBy.filter((b) => b === 'daily-count' || b === 'daily-amount'),
      };
    }),
  );

  const head = $derived(headline(rows.filter((r) => r.allowed).map((r) => r.advice)));
  const center = $derived.by((): [string, string] => {
    switch (head.kind) {
      case 'idle':
        return ['nic nepodáno', formatTime(now)];
      case 'none':
        return ['', formatTime(now)];
      case 'ready':
        return [
          'teď můžete',
          head.substances.length > 1 ? 'oba léky' : substanceById(head.substances[0]!).name.toLowerCase(),
        ];
      case 'wait':
        return [
          `${substanceById(head.next.substance).name.toLowerCase()} za`,
          formatDuration(head.next.availableAt - now),
        ];
    }
  });

  const hand = $derived(clockAngle(now));
  const handFrom = $derived(polar(C, C, innerEdge - 4, hand));
  const handTo = $derived(polar(C, C, 121, hand));
  const knob = $derived(polar(C, C, innerEdge - 9, hand));
  const ticks = Array.from({ length: 12 }, (_, i) => [polar(C, C, 118, i * 30), polar(C, C, 111, i * 30)]);
</script>

<section class="clock" class:compact class:card={!compact}>
  <svg viewBox="0 0 260 260" aria-hidden="true">
    <circle class="face" cx={C} cy={C} r="122" />
    {#each ticks as [[x1, y1], [x2, y2]]}
      <line class="tick" {x1} {y1} {x2} {y2} />
    {/each}
    {#if !compact}
      <text class="numeral" x={C} y={C - innerEdge + 18}>12</text>
      <text class="numeral" x={C} y={C + innerEdge - 7}>6</text>
    {/if}
    {#each rows as row (row.substance.id)}
      <circle class="track" cx={C} cy={C} r={row.r} style:stroke="var(--{row.color}-soft)" stroke-width={WIDTH} />
      {#if row.ring.kind === 'arc'}
        {@const [ex, ey] = polar(C, C, row.r, row.ring.from + row.ring.sweep)}
        <path
          class="arc"
          d={arcPath(C, C, row.r, row.ring.from, row.ring.sweep)}
          style:stroke="var(--{row.color})"
          stroke-width={WIDTH}
        />
        <circle class="end" cx={ex} cy={ey} r="4" />
      {:else if row.ring.kind === 'full'}
        <circle class="arc full" cx={C} cy={C} r={row.r} style:stroke="var(--{row.color})" stroke-width={WIDTH} />
      {/if}
    {/each}
    <line class="hand" x1={handFrom[0]} y1={handFrom[1]} x2={handTo[0]} y2={handTo[1]} />
    <circle class="knob" cx={knob[0]} cy={knob[1]} r="5" />
    {#if !compact}
      <text class="small" x={C} y={C - 12}>{center[0]}</text>
      <text class="big" x={C} y={C + 16}>{center[1]}</text>
    {/if}
  </svg>

  <div class="text">
    {#if compact && name}
      <p class="name"><strong>{name}</strong></p>
    {/if}
    {#if head.kind === 'idle'}
      <p class="muted">
        Za posledních 24 hodin jste nic nezapsali. Po zapsání dávky tu uvidíte, kdy je možná další.
      </p>
    {:else}
      <ul>
        {#each rows as row (row.substance.id)}
          <li>
            <span class="dot" style:background="var(--{row.color})" aria-hidden="true"></span>
            <span>
              <strong>{row.substance.name}</strong>
              {#if !row.allowed}
                – jen po poradě s lékařem
              {:else if row.advice.availableNow}
                – můžete hned
              {:else}
                {row.ring.kind === 'full' ? 'až' : ''} v
                <strong>{dayPrefix(row.advice.availableAt, now)}{formatTime(row.advice.availableAt)}</strong>
                <span class="muted">
                  (za {formatDuration(row.advice.availableAt - now)}{#each row.daily as reason}, {reasonText(reason)}{/each})
                </span>
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if compact && href}
      <p><a {href}>Otevřít deník</a></p>
    {/if}
  </div>
</section>

<style>
  .clock {
    display: grid;
    gap: 12px;
  }
  .clock.compact {
    grid-template-columns: 96px minmax(0, 1fr);
    align-items: center;
    gap: 14px;
  }
  svg {
    display: block;
    width: 100%;
    max-width: 280px;
    margin: 0 auto;
    height: auto;
  }
  .face {
    fill: var(--face, var(--bg));
    stroke: var(--border);
  }
  .tick {
    stroke: var(--muted);
    stroke-width: 2.5;
    stroke-linecap: round;
    opacity: 0.6;
  }
  .numeral {
    fill: var(--muted);
    opacity: 0.7;
    font-size: 14px;
    font-weight: 700;
    text-anchor: middle;
  }
  .track,
  .arc {
    fill: none;
  }
  .arc {
    stroke-linecap: round;
  }
  .arc.full {
    stroke-linecap: butt;
    stroke-dasharray: 7 5;
    opacity: 0.75;
  }
  .end {
    fill: var(--surface);
  }
  .hand {
    stroke: var(--text);
    stroke-width: 4;
    stroke-linecap: round;
  }
  .knob {
    fill: var(--text);
  }
  .small,
  .big {
    text-anchor: middle;
  }
  .small {
    fill: var(--muted);
    font-size: 14px;
  }
  .big {
    fill: var(--text);
    font-size: 24px;
    font-weight: 800;
  }
  .text p {
    margin: 0;
  }
  .compact .text {
    display: grid;
    gap: 4px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .compact ul {
    gap: 2px;
    font-size: 0.95rem;
  }
  li {
    display: flex;
    gap: 10px;
    align-items: baseline;
  }
  .dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    flex: none;
    transform: translateY(1px);
  }
  a {
    font-weight: 700;
  }
</style>
