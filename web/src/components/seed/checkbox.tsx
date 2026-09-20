// Based on seed-design docs/registry/react/ui/checkbox.tsx
import {
  Checkbox as SeedCheckbox,
  Fieldset as SeedFieldset,
  PrefixIcon,
  VisuallyHidden,
} from "@seed-design/react";
import type { FieldLabelVariantProps } from "@seed-design/css/recipes/field-label";
import {
  checkboxGroup,
  type CheckboxGroupVariantProps,
} from "@seed-design/css/recipes/checkbox-group";
import * as React from "react";
import {
  IconCheckmarkFatFill,
  IconExclamationmarkCircleFill,
  IconMinusFatFill,
} from "./icons";

export interface CheckboxGroupProps extends SeedFieldset.RootProps, CheckboxGroupVariantProps {
  label?: React.ReactNode;
  labelWeight?: FieldLabelVariantProps["weight"];
  indicator?: React.ReactNode;
  showRequiredIndicator?: boolean;
  description?: React.ReactNode;
  errorMessage?: React.ReactNode;
}

export const CheckboxGroup = React.forwardRef<HTMLDivElement, CheckboxGroupProps>(
  (
    { label, labelWeight, indicator, showRequiredIndicator, description, errorMessage, children, ...props },
    ref,
  ) => {
    const [variantProps, restProps] = checkboxGroup.splitVariantProps(props);
    const labelId = React.useId();
    return (
      <SeedFieldset.Root ref={ref} {...restProps}>
        {(label || indicator) && (
          <SeedFieldset.Header>
            <SeedFieldset.Label weight={labelWeight} id={labelId}>
              {label}
              {showRequiredIndicator && <SeedFieldset.RequiredIndicator />}
              {/* 라벨 안의 "선택" 배지는 눈으로만 읽는 표시다(접근명 오염 방지). */}
              {indicator && (
                <SeedFieldset.IndicatorText aria-hidden="true">{indicator}</SeedFieldset.IndicatorText>
              )}
            </SeedFieldset.Label>
          </SeedFieldset.Header>
        )}
        {/* role="group" 요소에 화면에 보이는 그룹 이름을 연결한다(QA L7) */}
        <SeedCheckbox.Group {...variantProps} aria-labelledby={label ? labelId : undefined}>
          {children}
        </SeedCheckbox.Group>
        {(description || errorMessage) && (
          <SeedFieldset.Footer>
            {description &&
              (errorMessage ? (
                <VisuallyHidden asChild>
                  <SeedFieldset.Description>{description}</SeedFieldset.Description>
                </VisuallyHidden>
              ) : (
                <SeedFieldset.Description>{description}</SeedFieldset.Description>
              ))}
            {errorMessage && (
              <SeedFieldset.ErrorMessage>
                <PrefixIcon svg={<IconExclamationmarkCircleFill />} />
                {errorMessage}
              </SeedFieldset.ErrorMessage>
            )}
          </SeedFieldset.Footer>
        )}
      </SeedFieldset.Root>
    );
  },
);
CheckboxGroup.displayName = "CheckboxGroup";

export interface CheckboxProps extends SeedCheckbox.RootProps {
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  rootRef?: React.Ref<HTMLLabelElement>;
  label?: React.ReactNode;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ inputProps, rootRef, label, ...otherProps }, ref) => {
    return (
      <SeedCheckbox.Root ref={rootRef} {...otherProps}>
        <SeedCheckbox.Control>
          <SeedCheckbox.Indicator
            unchecked={otherProps.variant === "ghost" ? <IconCheckmarkFatFill /> : null}
            checked={<IconCheckmarkFatFill />}
            indeterminate={<IconMinusFatFill />}
          />
        </SeedCheckbox.Control>
        <SeedCheckbox.Label>{label}</SeedCheckbox.Label>
        <SeedCheckbox.HiddenInput ref={ref} {...inputProps} />
      </SeedCheckbox.Root>
    );
  },
);
Checkbox.displayName = "Checkbox";
