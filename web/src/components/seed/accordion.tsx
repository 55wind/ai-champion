// Based on seed-design docs/registry/react/ui/accordion.tsx
import { Accordion as SeedAccordion } from "@seed-design/react";
import * as React from "react";
import { IconChevronDownSmallLine } from "./icons";

export const Accordion = SeedAccordion.Root;
export const AccordionItem = SeedAccordion.Item;
export const AccordionContent = SeedAccordion.Content;

export interface AccordionTriggerProps
  extends Omit<SeedAccordion.TriggerProps, "children" | "title" | "prefix"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  prefix?: React.ReactNode;
  headingLevel?: SeedAccordion.HeaderProps["headingLevel"];
}

export const AccordionTrigger = React.forwardRef<HTMLButtonElement, AccordionTriggerProps>(
  ({ title, description, prefix, headingLevel, ...props }, ref) => (
    <SeedAccordion.Header headingLevel={headingLevel}>
      <SeedAccordion.Trigger ref={ref} {...props}>
        {prefix && <SeedAccordion.Prefix>{prefix}</SeedAccordion.Prefix>}
        <SeedAccordion.Body>
          <SeedAccordion.Title>{title}</SeedAccordion.Title>
          {description && <SeedAccordion.Description>{description}</SeedAccordion.Description>}
        </SeedAccordion.Body>
        <SeedAccordion.SuffixIcon>
          <IconChevronDownSmallLine />
        </SeedAccordion.SuffixIcon>
      </SeedAccordion.Trigger>
    </SeedAccordion.Header>
  ),
);
AccordionTrigger.displayName = "AccordionTrigger";
