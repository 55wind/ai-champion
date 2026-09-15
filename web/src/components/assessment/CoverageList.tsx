import { Badge, HStack, Text, VStack } from "@seed-design/react";
import type { SourceCoverage } from "../../api/types";
import { formatDateTime } from "../../lib/format";
import { Tag } from "../common";
import {
  COVERAGE_STATUS_LABEL,
  COVERAGE_STATUS_TONE,
  SOURCE_TYPE_LABEL,
} from "../../lib/labels";

export function CoverageList({ coverage }: { coverage: SourceCoverage[] }) {
  if (coverage.length === 0) {
    return (
      <Text as="p" textStyle="t4Regular" color="fg.neutralSubtle">
        아직 검색 기록이 없어요.
      </Text>
    );
  }
  return (
    <div className="bp-table-wrap">
      <table className="bp-table bp-table--wide">
        <thead>
          <tr>
            <th scope="col">검색 소스</th>
            <th scope="col">상태</th>
            <th scope="col">결과</th>
            <th scope="col">검색 질의</th>
            <th scope="col">검색 일시</th>
          </tr>
        </thead>
        <tbody>
          {coverage.map((c, i) => (
            <tr key={`${c.source_name}-${i}`}>
              <td>
                <VStack gap="x0_5">
                  <Text textStyle="t3Medium" color="fg.neutral">
                    {c.source_name}
                  </Text>
                  <Text textStyle="t2Regular" color="fg.neutralSubtle">
                    {SOURCE_TYPE_LABEL[c.source_type] ?? c.source_type}
                  </Text>
                </VStack>
              </td>
              <td>
                <VStack gap="x1" align="flex-start">
                  <Badge tone={COVERAGE_STATUS_TONE[c.status]} variant="weak">
                    {COVERAGE_STATUS_LABEL[c.status] ?? c.status}
                  </Badge>
                  {c.error && (
                    <Text textStyle="t2Regular" color="fg.critical" style={{ maxWidth: 220 }}>
                      {c.error}
                    </Text>
                  )}
                </VStack>
              </td>
              <td style={{ whiteSpace: "nowrap" }}>{c.result_count}건</td>
              <td>
                {c.queries.length ? (
                  <HStack gap="x1" wrap style={{ minWidth: 180 }}>
                    {c.queries.map((q) => (
                      <Tag key={q}>{q}</Tag>
                    ))}
                  </HStack>
                ) : (
                  "-"
                )}
              </td>
              <td style={{ whiteSpace: "nowrap" }}>{formatDateTime(c.searched_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
