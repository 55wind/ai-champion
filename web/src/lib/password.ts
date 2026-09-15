/** 미공개 아이디어를 보관하는 서비스 수준의 비밀번호 규칙(QA M6). 서버(Identity Platform) 정책과 같게 유지한다. */
export const PASSWORD_RULE = "영문과 숫자를 포함해 8자 이상";

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "비밀번호는 8자 이상이어야 해요.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "비밀번호에 영문과 숫자를 모두 넣어 주세요.";
  return null;
}
