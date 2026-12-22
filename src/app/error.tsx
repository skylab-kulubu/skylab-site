"use client";

import SkylcnScope from "@/components/skylcn/SkylcnScope";
import ErrorScene from "@/components/skylcn/ErrorScene";
import { useCmsPanelSwitch } from "@/components/providers/SkylabCmsProvider";

// A page that failed to render, inside the root layout. Drawn with skylcn-ui: see SkylcnScope.
// The editing panel is outside this boundary and may hold an unsaved change, which nothing asks
// about before a reload: an editor's page is loaded again only by the scene's button.
export default function Error({ error }: { error: unknown }) {
  const { canEdit } = useCmsPanelSwitch();
  return (
    <SkylcnScope>
      <ErrorScene error={canEdit ? undefined : error} />
    </SkylcnScope>
  );
}
