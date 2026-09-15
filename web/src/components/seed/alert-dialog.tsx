// Based on seed-design docs/registry/react/ui/alert-dialog.tsx
import { ActionButton, Dialog, type ActionButtonProps } from "@seed-design/react";
import * as React from "react";

export interface AlertDialogRootProps extends Dialog.RootProps {}

export const AlertDialogRoot = ({ children, ...otherProps }: AlertDialogRootProps) => (
  <Dialog.Root role="alertdialog" closeOnInteractOutside={false} {...otherProps}>
    {children}
  </Dialog.Root>
);

export const AlertDialogContent = React.forwardRef<HTMLDivElement, Dialog.ContentProps>(
  ({ children, ...otherProps }, ref) => (
    <Dialog.Positioner>
      <Dialog.Backdrop />
      <Dialog.Content ref={ref} {...otherProps}>
        {children}
      </Dialog.Content>
    </Dialog.Positioner>
  ),
);
AlertDialogContent.displayName = "AlertDialogContent";

export const AlertDialogHeader = Dialog.Header;
export const AlertDialogTitle = Dialog.Title;
export const AlertDialogDescription = Dialog.Description;
export const AlertDialogFooter = Dialog.Footer;

export interface AlertDialogActionProps
  extends Omit<Dialog.ActionProps, "color">,
    ActionButtonProps {}

export const AlertDialogAction = React.forwardRef<HTMLButtonElement, AlertDialogActionProps>(
  (props, ref) => (
    <Dialog.Action asChild>
      <ActionButton {...props} ref={ref} />
    </Dialog.Action>
  ),
);
AlertDialogAction.displayName = "AlertDialogAction";
