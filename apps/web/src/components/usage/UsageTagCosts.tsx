import { isCategorizedLiteLLMRequestTag } from "@t3tools/contracts/providerInstance";
import {
  type UsageGatewayTagCost,
  type UsageProviderKind,
  type UsageTagCost,
} from "@t3tools/contracts/usage";
import * as Arr from "effect/Array";
import { msg, useGT, useMessages } from "gt-react";
import type { MessageResolver } from "../../i18n/messages";
import { useState } from "react";
import * as Schema from "effect/Schema";
import { formatCount, formatUsd } from "@t3tools/shared/usageFormat";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Menu, MenuCheckboxItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { PROVIDER_ORDER, PROVIDER_PRESENTATION } from "./usageProviders";

const ALL = "all";
const HiddenTags = Schema.Array(Schema.String);

interface TagRow {
  readonly key: string;
  readonly tag: string;
  readonly prefix: string;
  readonly provider?: UsageProviderKind;
  readonly costUsd: number;
  readonly cost: string;
  readonly counts: readonly string[];
}

const tagPrefix = (tag: string) =>
  isCategorizedLiteLLMRequestTag(tag) ? tag.slice(0, tag.indexOf(":") + 1) : "";

function gatewayTagRows(rows: readonly UsageGatewayTagCost[]): TagRow[] {
  const totals = new Map<string, { costUsd: number; requests: number }>();
  for (const row of rows) {
    const previous = totals.get(row.tag) ?? { costUsd: 0, requests: 0 };
    totals.set(row.tag, {
      costUsd: previous.costUsd + row.costUsd,
      requests: previous.requests + row.requests,
    });
  }
  return [...totals].map(([tag, { costUsd, requests }]) => ({
    key: tag,
    tag,
    prefix: tagPrefix(tag),
    costUsd,
    cost: formatUsd(costUsd),
    counts: [formatCount(requests)],
  }));
}

function estimateTagRows(rows: readonly UsageTagCost[], m: MessageResolver): TagRow[] {
  return rows.map((row) => ({
    key: JSON.stringify([row.provider, row.tag]),
    tag: row.tag,
    prefix: tagPrefix(row.tag),
    provider: row.provider,
    costUsd: row.costUsd,
    cost:
      row.pricedTurns === 0
        ? m(msg`Unpriced`)
        : `${formatUsd(row.costUsd)}${row.unpricedTurns > 0 ? "+" : ""}`,
    counts: [formatCount(row.pricedTurns), formatCount(row.unpricedTurns)],
  }));
}

export function UsageTagCosts({
  estimates,
  gateway,
}: {
  readonly estimates: readonly UsageTagCost[];
  /** Gateway-reported spend; when present it replaces the local estimates. */
  readonly gateway: readonly UsageGatewayTagCost[] | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState(ALL);
  const [provider, setProvider] = useState<UsageProviderKind | typeof ALL>(ALL);
  const [hiddenTags, setHiddenTags] = useLocalStorage(
    "t3code:usage-hidden-tags:v1",
    [] as readonly string[],
    HiddenTags,
  );
  const fromGateway = gateway !== undefined;
  const rows = fromGateway ? gatewayTagRows(gateway) : estimateTagRows(estimates, m);
  const countHeadings = fromGateway ? [gt`Requests`] : [gt`Priced turns`, gt`Unpriced`];
  const hidden = new Set(hiddenTags);
  const tags = [...new Set(rows.map((row) => row.tag))].toSorted();
  const prefixes = new Set(rows.map((row) => row.prefix));
  const labels = new Map([
    ["project:", gt`Project`],
    ["repo:", gt`Repository`],
    ["jira:", gt`Jira ticket`],
    ["env:", gt`Environment`],
  ]);
  for (const prefix of [...prefixes].toSorted()) {
    if (prefix && !labels.has(prefix)) labels.set(prefix, prefix.slice(0, -1));
  }
  labels.set("", gt`Other tags`);
  const categories = [...labels].filter(([prefix]) => prefixes.has(prefix));
  const providers = PROVIDER_ORDER.filter((value) => rows.some((row) => row.provider === value));
  const query = search.trim().toLowerCase();
  const matching = rows.filter(
    (row) =>
      !hidden.has(row.tag) &&
      (kind === ALL || row.prefix === kind) &&
      (fromGateway || provider === ALL || row.provider === provider) &&
      row.tag.toLowerCase().includes(query),
  );
  matching.sort((a, b) => b.costUsd - a.costUsd || a.tag.localeCompare(b.tag));
  const peak = matching[0]?.costUsd ?? 0;
  const groups = Arr.groupBy(matching.slice(0, 100), (row) => row.prefix);
  const hiddenCount = tags.filter((tag) => hidden.has(tag)).length;
  const toggleTag = (tag: string, shown: boolean) =>
    setHiddenTags((previous) =>
      shown ? previous.filter((value) => value !== tag) : [...previous, tag],
    );

  return (
    <section className="flex flex-col gap-3" aria-labelledby="tag-cost-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="tag-cost-heading" className="text-sm font-medium text-foreground">
          {fromGateway ? gt`Spend by request tag` : gt`Cost by request tag`}
        </h2>
        <div className="flex flex-wrap items-center gap-1">
          <Select value={kind} onValueChange={(value) => setKind(value ?? ALL)}>
            <SelectTrigger aria-label={gt`Tag type`} size="compact" className="w-auto min-w-0">
              <SelectValue>
                {kind === ALL ? gt`All types` : (labels.get(kind) ?? kind.slice(0, -1))}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              <SelectItem value={ALL}>{gt`All types`}</SelectItem>
              {categories.map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          {fromGateway ? null : (
            <Select value={provider} onValueChange={(value) => setProvider(value ?? ALL)}>
              <SelectTrigger
                aria-label={gt`Tag provider`}
                size="compact"
                className="w-auto min-w-0"
              >
                <SelectValue>
                  {provider === ALL ? gt`All providers` : PROVIDER_PRESENTATION[provider].label}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                <SelectItem value={ALL}>{gt`All providers`}</SelectItem>
                {providers.map((value) => (
                  <SelectItem key={value} value={value}>
                    {PROVIDER_PRESENTATION[value].label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          )}
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="ghost" />} disabled={tags.length === 0}>
              {hiddenCount === 0
                ? gt`Hide tags`
                : gt`${{ count: formatCount(hiddenCount) }} hidden`}
            </MenuTrigger>
            <MenuPopup align="end" className="max-h-80">
              <MenuCheckboxItem
                checked={hiddenCount === 0}
                closeOnClick={false}
                onCheckedChange={(checked) =>
                  setHiddenTags((previous) =>
                    checked
                      ? previous.filter((tag) => !tags.includes(tag))
                      : [...previous, ...tags],
                  )
                }
              >
                {gt`Show all tags`}
              </MenuCheckboxItem>
              <MenuSeparator />
              {tags.map((tag) => (
                <MenuCheckboxItem
                  key={tag}
                  checked={!hidden.has(tag)}
                  closeOnClick={false}
                  onCheckedChange={(checked) => toggleTag(tag, checked)}
                >
                  <span className="truncate font-mono text-xs">{tag}</span>
                </MenuCheckboxItem>
              ))}
            </MenuPopup>
          </Menu>
          <div className="w-48 max-w-full">
            <Input
              aria-label={gt`Search request tags`}
              placeholder={gt`Search tags`}
              size="sm"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {fromGateway
          ? gt`Spend the LiteLLM gateway reports for your keys, in daily totals.`
          : gt`The gateway did not share tag spend for this key, so these are local main-agent estimates at gateway rates. Unpriced turns are excluded.`}{" "}
        {gt`A request can carry several tags, so rows do not add up to total spend.`}
      </p>
      {matching.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">
          {rows.length > 0
            ? gt`No tags match these filters.`
            : gt`No tag spend in this period. Run a tagged LiteLLM turn to start tracking.`}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-medium">{gt`Tag`}</th>
                {fromGateway ? null : <th className="px-3 pb-2 font-medium">{gt`Provider`}</th>}
                <th className="pb-2 text-right font-medium">
                  {fromGateway ? gt`Spend` : gt`Estimate`}
                </th>
                {countHeadings.map((heading) => (
                  <th key={heading} className="ps-3 pb-2 text-right font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            {categories.map(([prefix, label]) => {
              const group = groups[prefix];
              if (!group) return null;
              return (
                <tbody key={prefix}>
                  <tr>
                    <th
                      scope="rowgroup"
                      colSpan={fromGateway ? 3 : 5}
                      className="break-all pt-4 pb-1 text-start font-medium"
                    >
                      {label}
                    </th>
                  </tr>
                  {group.map((row) => (
                    <tr key={row.key} className="border-b border-border/50">
                      <td className="min-w-32 py-3">
                        <span className="break-all font-mono text-xs">
                          {row.tag.slice(prefix.length)}
                        </span>
                        <div className="mt-1 h-1 rounded-full bg-muted" aria-hidden>
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${peak === 0 ? 0 : (row.costUsd / peak) * 100}%` }}
                          />
                        </div>
                      </td>
                      {row.provider === undefined ? null : (
                        <td className="px-3 text-xs text-muted-foreground">
                          {PROVIDER_PRESENTATION[row.provider].label}
                        </td>
                      )}
                      <td className="text-right tabular-nums">{row.cost}</td>
                      {row.counts.map((value, index) => (
                        <td
                          key={countHeadings[index]}
                          className={
                            index === 0
                              ? "ps-3 text-right tabular-nums"
                              : "ps-3 text-right tabular-nums text-muted-foreground"
                          }
                        >
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
          {matching.length > 100 ? (
            <p className="pt-2 text-xs text-muted-foreground">
              {gt`Showing the first 100 rows. Use the filters to narrow the list.`}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
