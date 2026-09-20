// Based on seed-design docs/registry/react/ui/attachment-field.tsx (Dropzone 변형)
import {
  ActionButton,
  AttachmentInput as SeedAttachmentInput,
  Field as SeedField,
  Icon,
  PrefixIcon,
  VisuallyHidden,
} from "@seed-design/react";
import {
  useFileUploadContext,
  type FileEntry,
  type UseFileUploadReturn,
} from "@seed-design/react/primitive";
import * as React from "react";
import { formatBytes } from "../../lib/format";
import {
  IconArrowClockwiseLine,
  IconArrowUpLine,
  IconExclamationmarkCircleFill,
  IconPaperclipLine,
  IconXmarkLine,
} from "./icons";
import { ProgressCircle } from "./progress-circle";

export interface AttachmentFieldProps extends Omit<SeedAttachmentInput.RootProps, "asChild"> {
  label?: React.ReactNode;
  indicator?: React.ReactNode;
  description?: React.ReactNode;
  errorMessage?: React.ReactNode;
}

export const AttachmentField = ({
  label,
  indicator,
  description,
  errorMessage,
  children,
  ...props
}: AttachmentFieldProps) => {
  const renderErrorMessage = errorMessage && props.invalid;
  return (
    <SeedField.Root
      name={props.name}
      disabled={props.disabled}
      required={props.required}
      invalid={props.invalid}
      readOnly={props.readOnly}
    >
      {(label || indicator) && (
        <SeedField.Header>
          <SeedField.Label>
            {label}
            {/* 라벨 안의 "선택" 배지는 눈으로만 읽는 표시다(접근명 오염 방지). */}
            {indicator && (
              <SeedField.IndicatorText aria-hidden="true">{indicator}</SeedField.IndicatorText>
            )}
          </SeedField.Label>
        </SeedField.Header>
      )}
      <SeedAttachmentInput.Root {...props}>
        {children}
        <SeedAttachmentInput.HiddenInput />
      </SeedAttachmentInput.Root>
      {(description || renderErrorMessage) && (
        <SeedField.Footer>
          {description &&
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
        </SeedField.Footer>
      )}
    </SeedField.Root>
  );
};

export interface AttachmentDropzoneProps {
  selectLabel?: string;
  /** 화면에 같은 "파일 선택" 버튼이 여러 개일 때 보조기술에 전달할 고유 이름 */
  selectAriaLabel?: string;
  dropLabel?: string;
  onRetry?: (
    fileEntry: FileEntry,
    helpers: Pick<UseFileUploadReturn, "updateFileEntryStatus">,
  ) => void;
}

export const AttachmentDropzone = ({
  selectLabel = "파일 선택",
  selectAriaLabel,
  dropLabel = "또는 여기로 드래그해서 업로드",
  onRetry,
}: AttachmentDropzoneProps) => {
  const { triggerProps, acceptedFileEntries } = useFileUploadContext();
  return (
    <>
      {acceptedFileEntries.length === 0 && (
        <SeedAttachmentInput.Dropzone>
          <ActionButton
            variant="neutralWeak"
            size="small"
            layout="withText"
            {...triggerProps}
            aria-label={selectAriaLabel ?? selectLabel}
          >
            <PrefixIcon svg={<IconArrowUpLine />} />
            {selectLabel}
          </ActionButton>
          <SeedAttachmentInput.DropzoneLabel>{dropLabel}</SeedAttachmentInput.DropzoneLabel>
        </SeedAttachmentInput.Dropzone>
      )}
      <SeedAttachmentInput.Container>
        <SeedAttachmentInput.ItemGroup>
          <SeedAttachmentInput.Context>
            {({ acceptedFileEntries: entries, updateFileEntryStatus }) =>
              entries.map((fileEntry) => (
                <AttachmentInputItem
                  key={fileEntry.id}
                  fileEntry={fileEntry}
                  {...(onRetry && {
                    onRetry: () => onRetry(fileEntry, { updateFileEntryStatus }),
                  })}
                />
              ))
            }
          </SeedAttachmentInput.Context>
        </SeedAttachmentInput.ItemGroup>
      </SeedAttachmentInput.Container>
    </>
  );
};

export interface AttachmentInputItemProps extends Omit<SeedAttachmentInput.ItemProps, "children"> {
  onRetry?: () => void;
}

export const AttachmentInputItem = React.forwardRef<HTMLLIElement, AttachmentInputItemProps>(
  ({ onRetry, ...props }, ref) => (
    <SeedAttachmentInput.Item ref={ref} {...props}>
      <SeedAttachmentInput.ItemImage />
      <SeedAttachmentInput.ItemThumbnail>
        <Icon svg={<IconPaperclipLine />} />
      </SeedAttachmentInput.ItemThumbnail>
      <SeedAttachmentInput.ItemMetadata>
        <SeedAttachmentInput.ItemName />
        <SeedAttachmentInput.ItemSize formatBytes={formatBytes} />
      </SeedAttachmentInput.ItemMetadata>
      <SeedAttachmentInput.ItemBackdrop status="uploading">
        {(entry) => (
          <ProgressCircle
            size="24"
            tone="neutral"
            {...("progress" in entry && entry.progress !== undefined && { value: entry.progress })}
          />
        )}
      </SeedAttachmentInput.ItemBackdrop>
      {onRetry && (
        <SeedAttachmentInput.ItemBackdrop status="error">
          <SeedAttachmentInput.ItemActionButton onClick={onRetry}>
            <Icon svg={<IconArrowClockwiseLine />} />
            재시도
          </SeedAttachmentInput.ItemActionButton>
        </SeedAttachmentInput.ItemBackdrop>
      )}
      <SeedAttachmentInput.ItemRemoveButton aria-label="파일 제거">
        <Icon svg={<IconXmarkLine />} />
      </SeedAttachmentInput.ItemRemoveButton>
    </SeedAttachmentInput.Item>
  ),
);
AttachmentInputItem.displayName = "AttachmentInputItem";
