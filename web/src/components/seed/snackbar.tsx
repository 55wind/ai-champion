// Based on seed-design docs/registry/react/ui/snackbar.tsx
import { Snackbar as SeedSnackbar } from "@seed-design/react";
import * as React from "react";
import { IconCheckmarkCircleFill, IconExclamationmarkCircleFill } from "./icons";

export const SnackbarProvider = ({ children, ...otherProps }: SeedSnackbar.RootProviderProps) => (
  <SeedSnackbar.RootProvider {...otherProps}>
    {children}
    <SeedSnackbar.Region>
      <SeedSnackbar.Renderer />
    </SeedSnackbar.Region>
  </SeedSnackbar.RootProvider>
);

export interface SnackbarProps extends SeedSnackbar.RootProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const Snackbar = React.forwardRef<HTMLDivElement, SnackbarProps>(
  ({ variant = "default", message, actionLabel, onAction, ...otherProps }, ref) => (
    <SeedSnackbar.Root ref={ref} variant={variant} {...otherProps}>
      {variant !== "default" && (
        <SeedSnackbar.PrefixIcon
          svg={variant === "positive" ? <IconCheckmarkCircleFill /> : <IconExclamationmarkCircleFill />}
        />
      )}
      <SeedSnackbar.Content>
        <SeedSnackbar.Message>{message}</SeedSnackbar.Message>
        {actionLabel && (
          <SeedSnackbar.ActionButton onClick={onAction}>{actionLabel}</SeedSnackbar.ActionButton>
        )}
      </SeedSnackbar.Content>
      <SeedSnackbar.HiddenCloseButton>닫기</SeedSnackbar.HiddenCloseButton>
    </SeedSnackbar.Root>
  ),
);
Snackbar.displayName = "Snackbar";
