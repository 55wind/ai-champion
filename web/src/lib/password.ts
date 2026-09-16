/** 미공개 아이디어를 보관하는 서비스 수준의 비밀번호 규칙(QA M6). 서버(Identity Platform) 정책과 같게 유지한다. */
export const PASSWORD_RULE = "대문자·소문자·특수문자를 포함해 8자 이상";

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "비밀번호는 8자 이상이어야 해요.";
  if (!/[A-Z]/.test(pw)) return "대문자를 하나 이상 넣어 주세요.";
  if (!/[a-z]/.test(pw)) return "소문자를 하나 이상 넣어 주세요.";
  if (!/[^A-Za-z0-9]/.test(pw)) return "특수문자를 하나 이상 넣어 주세요.";
  return null;
}
