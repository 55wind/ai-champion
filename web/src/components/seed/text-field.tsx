// Based on seed-design docs/registry/react/ui/text-field.tsx
import {
  Field as SeedField,
  PrefixIcon,
  TextField as SeedTextField,
  useTextFieldWithGraphemes,
  VisuallyHidden,
  type UseTextFieldWithGraphemesParams,
} from "@seed-design/react";
import type { FieldLabelVariantProps } from "@seed-design/css/recipes/field-label";
import * as React from "react";
import { IconExclamationmarkCircleFill } from "./icons";

export interface TextFieldProps
  extends Omit<SeedTextField.RootProps, "prefix" | "onValueChange" | "asChild"> {
  label?: React.ReactNode;
  labelWeight?: FieldLabelVariantProps["weight"];
  indicator?: React.ReactNode;
  prefixIcon?: React.ReactNode;
  prefix?: React.ReactNode;
  suffixIcon?: React.ReactNode;
  suffix?: React.ReactNode;
  description?: React.ReactNode;
  errorMessage?: React.ReactNode;
  hideCharacterCount?: boolean;
  maxGraphemeCount?: number;
  showRequiredIndicator?: boolean;
  fieldRef?: React.Ref<HTMLDivElement>;
  onValueChange?: UseTextFieldWithGraphemesParams["onValueChange"];
}

export const TextField = React.forwardRef<HTMLDivElement, TextFieldProps>(
  (
    {
      prefix,
      prefixIcon,
      suffix,
      suffixIcon,
      label,
      labelWeight,
      indicator,
      description,
      errorMessage,
      hideCharacterCount,
      children,
      required,
      disabled,
      invalid,
      readOnly,
      name,
      showRequiredIndicator,
      value,
      defaultValue,
      onValueChange,
      maxGraphemeCount,
      fieldRef,
      ...otherProps
    },
    ref,
  ) => {
    const { textFieldRootProps, counterProps } = useTextFieldWithGraphemes({
      value,
      defaultValue,
      onValueChange,
      maxGraphemeCount,
    });

    const renderHeader = label || indicator;
    const renderDescription = !!description;
    const renderErrorMessage = errorMessage && invalid;
    const renderGraphemeCount = !hideCharacterCount && maxGraphemeCount !== undefined;
    const renderFooter = renderDescription || renderErrorMessage || renderGraphemeCount;

    return (
      <SeedField.Root
        required={required}
        disabled={disabled}
        invalid={invalid}
        readOnly={readOnly}
        name={name}
        ref={fieldRef}
      >
        {renderHeader && (
          <SeedField.Header>
            <SeedField.Label weight={labelWeight}>
              {label}
              {showRequiredIndicator && <SeedField.RequiredIndicator />}
              {/* 라벨 안의 "선택" 배지는 눈으로만 읽는 표시다. 접근명에 붙으면 "…URL선택"처럼 동작으로 들린다. */}
              {indicator && (
                <SeedField.IndicatorText aria-hidden="true">{indicator}</SeedField.IndicatorText>
              )}
            </SeedField.Label>
          </SeedField.Header>
        )}
        <SeedTextField.Root ref={ref} {...otherProps} {...textFieldRootProps}>
          {prefixIcon && <SeedTextField.PrefixIcon svg={prefixIcon} />}
          {prefix && <SeedTextField.PrefixText>{prefix}</SeedTextField.PrefixText>}
          {children}
          {suffix && <SeedTextField.SuffixText>{suffix}</SeedTextField.SuffixText>}
          {suffixIcon && <SeedTextField.SuffixIcon svg={suffixIcon} />}
        </SeedTextField.Root>
        {renderFooter && (
          <SeedField.Footer>
            {renderDescription &&
              (renderErrorMessage ? (
                <VisuallyHidden asChild>
                  <SeedField.Description>{description}</SeedField.Description>
                </VisuallyHidden>
              ) : (
                <SeedField.Description>{description}</SeedField.Description>
              ))}
            {renderErrorMessage && (
              <SeedField.ErrorMessage>
                <PrefixIcon svg={<IconExclamationmarkCircleFill />} />
                {errorMessage}
              </SeedField.ErrorMessage>
            )}
            {renderGraphemeCount && <SeedField.CharacterCount {...counterProps} />}
          </SeedField.Footer>
        )}
      </SeedField.Root>
    );
  },
);
TextField.displayName = "TextField";

export const TextFieldInput = SeedTextField.Input;
export const TextFieldTextarea = SeedTextField.Textarea;
