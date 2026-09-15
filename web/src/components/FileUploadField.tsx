import type { FileEntry, FileRejection, FileStatusDetails } from "@seed-design/react/primitive";
import { useCallback, useState } from "react";
import { uploadFile } from "../api/client";
import type { UploadPurpose } from "../api/types";
import { fileExtension, formatBytes } from "../lib/format";
import { MAX_UPLOAD_BYTES } from "../lib/labels";
import { AttachmentDropzone, AttachmentField } from "./seed/attachment-field";

export interface UploadState {
  objectUri: string | null;
  uploading: boolean;
  fileName: string | null;
}

interface Props {
  label: string;
  description?: string;
  purpose: UploadPurpose;
  extensions: string[];
  onChange: (state: UploadState) => void;
}

type UpdateStatus = (id: string, details: FileStatusDetails) => void;

export function FileUploadField({ label, description, purpose, extensions, onChange }: Props) {
  const [error, setError] = useState<string | null>(null);

  const runUpload = useCallback(
    async (entry: FileEntry, update: UpdateStatus) => {
      setError(null);
      update(entry.id, { status: "uploading" });
      onChange({ objectUri: null, uploading: true, fileName: entry.file.name });
      try {
        const uri = await uploadFile(entry.file, purpose);
        update(entry.id, { status: "success" });
        onChange({ objectUri: uri, uploading: false, fileName: entry.file.name });
      } catch (e) {
        update(entry.id, { status: "error" });
        setError(e instanceof Error ? e.message : "파일 업로드에 실패했습니다.");
        onChange({ objectUri: null, uploading: false, fileName: entry.file.name });
      }
    },
    [onChange, purpose],
  );

  const handleReject = (rejections: FileRejection[]) => {
    const errs = rejections.flatMap((r) => r.errors);
    if (errs.includes("FILE_TOO_LARGE")) {
      setError(`파일 크기는 최대 ${formatBytes(MAX_UPLOAD_BYTES)}까지 올릴 수 있어요.`);
    } else if (errs.includes("INVALID_TYPE") || errs.includes("INVALID_EXTENSION")) {
      setError(`${extensions.map((e) => e.toUpperCase()).join(", ")} 파일만 올릴 수 있어요.`);
    } else if (errs.includes("TOO_MANY_FILES")) {
      setError("파일은 하나만 올릴 수 있어요.");
    } else {
      setError("파일을 올릴 수 없어요.");
    }
  };

  return (
    <AttachmentField
      label={label}
      indicator="선택"
      description={
        description ??
        // 두 업로드 영역이 같은 형식의 안내를 쓰도록 여기서만 만든다.
        `${extensions.map((e) => e.toUpperCase()).join(" · ")} · 최대 ${formatBytes(MAX_UPLOAD_BYTES)} · 암호화되어 있으면 읽을 수 없어요.`
      }
      errorMessage={error}
      invalid={!!error}
      maxFiles={1}
      maxFileSize={MAX_UPLOAD_BYTES}
      accept={extensions.map((e) => `.${e}`)}
      validate={(file) => (extensions.includes(fileExtension(file.name)) ? null : ["INVALID_EXTENSION"])}
      onFileReject={handleReject}
      onFileAccept={(entries, { updateFileEntryStatus }) => {
        const entry = entries[0];
        if (entry) void runUpload(entry, updateFileEntryStatus);
      }}
      onAcceptedFileEntriesChange={(entries) => {
        if (entries.length === 0) {
          setError(null);
          onChange({ objectUri: null, uploading: false, fileName: null });
        }
      }}
    >
      <AttachmentDropzone
        selectAriaLabel={`${label} 선택`}
        onRetry={(entry, { updateFileEntryStatus }) => void runUpload(entry, updateFileEntryStatus)}
      />
    </AttachmentField>
  );
}
