// Based on seed-design docs/registry/react/ui/callout.tsx
import { PrefixIcon, Callout as SeedCallout } from "@seed-design/react";
import * as React from "react";

export interface CalloutProps
  extends Omit<
    SeedCallout.RootProps,
    "children" | "title" | "asChild" | "open" | "defaultOpen" | "onDismiss"
  > {
  prefixIcon?: React.ReactNode;
  title?: React.ReactNode;
  description: React.ReactNode;
  linkProps?: SeedCallout.LinkProps;
}

export const Callout = React.forwardRef<HTMLDivElement, CalloutProps>(
  ({ prefixIcon, title, description, linkProps, ...otherProps }, ref) => {
    return (
      <SeedCallout.Root ref={ref} {...otherProps}>
        {prefixIcon && <PrefixIcon svg={prefixIcon} />}
        <SeedCallout.Content>
          {title && <SeedCallout.Title>{title}</SeedCallout.Title>}
          <SeedCallout.Description>{description}</SeedCallout.Description>
          {linkProps && <SeedCallout.Link {...linkProps} />}
        </SeedCallout.Content>
      </SeedCallout.Root>
    );
  },
);
Callout.displayName = "Callout";
