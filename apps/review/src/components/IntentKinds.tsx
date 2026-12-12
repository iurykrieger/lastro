// An intent's kinds as chips under its name (P-025), in the app's language; nothing for an intent without kinds.
import type { IntentKind } from "@lastro/sdk";
import { useT } from "@/lib/i18n";
import { INTENT_KIND_LABEL } from "@/lib/kinds";

export function KindChips({ kinds }: { kinds?: readonly IntentKind[] }) {
  const t = useT();
  if (!kinds?.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-1.5" data-testid="intent-kinds" aria-label={t("Kinds", "Kinds")}>
      {kinds.map((k) => (
        <li key={k} className="rounded-full border bg-muted px-2 py-0.5 text-xs font-medium" data-kind={k}>
          {t(...INTENT_KIND_LABEL[k])}
        </li>
      ))}
    </ul>
  );
}
