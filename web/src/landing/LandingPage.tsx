import { SiteHeader } from "../components/SiteHeader";
import { RESULT_SECTIONS } from "../lib/resultSections";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@fontsource/yellowtail/400.css";
import "@fontsource-variable/geist";
import "./landing.css";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/context";
import { env } from "../lib/env";
import { Mascot } from "./Mascot";
import { Sticker, type StickerKind } from "./Stickers";

gsap.registerPlugin(ScrollTrigger);

const SECTIONS = [
  { id: "lp-hero", label: "시작" },
  { id: "lp-orbit", label: "검증 결과" },
  { id: "lp-check", label: "Check Now" },
  { id: "lp-story", label: "판독 과정" },
  { id: "lp-blocks", label: "요소별 겹침" },
  { id: "lp-result", label: "결과 화면" },
  { id: "lp-principles", label: "판단 원칙" },
  { id: "lp-faq", label: "FAQ" },
];

const ORBIT = RESULT_SECTIONS;

const CARDS: { tag: string; title: string; desc: string; icon: StickerKind }[] = [
  { tag: "Structure", title: "아이디어 구조표", desc: "문제·사용자·방식·기술·차별점 5축으로 나누고 빠진 정보를 짚어요.", icon: "bulb" },
  { tag: "Evidence", title: "유사 사례 원문 대조", desc: "링크·식별자는 검색 원본에서만 가져오고 인용 구간을 원문과 맞춰 봐요.", icon: "paper" },
  { tag: "Judgment", title: "출처별 판단", desc: "특허·시장·수상작 겹침을 하나의 점수로 뭉개지 않고 따로 판단해요.", icon: "patent" },
  { tag: "Rubric", title: "공모전 모의 평가", desc: "공식 배점이 있을 때만 점수를 내고, 감점 근거를 함께 보여 줘요.", icon: "award" },
  { tag: "Panel", title: "AI 심사위원 독립 심사", desc: "심사항목마다 2~3명이 따로 심사하고, 엇갈리면 다시 찾아봐요.", icon: "check" },
  { tag: "Blocks", title: "요소별 겹침", desc: "아이디어 조각을 빼고 옮기며 어떤 요소 때문에 겹치는지 직접 확인해요.", icon: "magnifier" },
];

const KEYWORDS: [string, "new" | "hit" | null][] = [
  ["특허 선행조사", "hit"], ["논문 검색", null], ["공모전 요강 분석", "hit"], ["HWP·HWPX 파싱", null],
  ["수상작 중복", null], ["원문 인용 대조", "new"], ["평가자 불일치", null], ["판단 유보", null],
  ["모의 평가", "hit"], ["심사위원 패널", "new"], ["버전 비교", null], ["요소별 겹침", "new"],
  ["근거 게이트", null], ["검색 커버리지", null], ["보완 우선순위", "hit"], ["리포트 내려받기", null],
];

const STAGES = [
  ["입력 검증", "파일 형식·크기를 검사하고 외부 문서를 비신뢰 데이터로 격리해요."],
  ["구조화", "아이디어는 5축으로, 공모전 요강은 심사 기준표로 정리해요."],
  ["질의 확장", "국문·영문 동의어와 상위 개념, 특허 분류 후보를 만들어요."],
  ["병렬 검색", "특허·논문·제품·수상작을 동시에 찾아요."],
  ["재정렬", "중복을 걷어 내고 BM25와 임베딩으로 순서를 매겨요."],
  ["근거 검사", "링크·식별자·인용 구간이 원문과 맞는지 확인해요."],
  ["독립 평가", "평가자 둘 이상이 서로 모른 채 판단해요."],
  ["불일치 처리", "판단이 엇갈리면 다시 찾아 최대 두 번 재평가해요."],
  ["리포트", "판단을 바꾸지 않고 읽기 좋은 리포트로 정리해요."],
] as const;

const SHOTS = [
  { src: "/landing/current-shot1.jpg", label: "출처별 판단" },
  { src: "/landing/current-shot2.jpg", label: "공모전 모의 평가" },
  { src: "/landing/current-shot3.jpg", label: "요소별 겹침" },
  { src: "/landing/current-shot4.jpg", label: "원문 대조" },
  { src: "/landing/current-shot5.jpg", label: "새 검증" },
];

const PRINCIPLES = [
  ["아이디어를 대신 만들지 않아요", "“이미 가진 아이디어를 판단하는 도구입니다. 대안이나 변형안을 제안하지 않아요.”"],
  ["근거는 원문에서만 가져와요", "“링크와 식별자는 검색 원본에서만 복사하고, 인용은 원문과 대조해요.”"],
  ["확인되지 않으면 확인됨이라 하지 않아요", "“검증된 근거가 없으면 ‘가능성 있음’이나 ‘근거 부족’으로 남겨요.”"],
  ["점수 하나로 뭉개지 않아요", "“특허·시장·수상작 판단은 따로 보여 주고, 공식 배점이 없으면 점수를 내지 않아요.”"],
  ["엇갈리면 판단을 유보해요", "“평가자끼리 충돌하면 다시 찾고, 그래도 남으면 결론 대신 쟁점을 보여 줘요.”"],
  ["검색 범위를 숨기지 않아요", "“실패한 소스와 공개 전 특허처럼 못 찾았을 수 있는 영역을 함께 알려 줘요.”"],
] as const;

const NUMBERS = [
  { n: 4, unit: "개", label: "동시 검색 출처" },
  { n: 9, unit: "단계", label: "판독 파이프라인" },
  { n: 3, unit: "명", label: "항목별 최대 심사위원" },
  { n: 2, unit: "회", label: "불일치 시 재검색" },
];

const FAQ = [
  ["아이디어를 새로 만들어 주나요?", "아니요. 브레인파트너는 이미 가진 아이디어를 근거로 판단하는 서비스예요. 겹치는 사례를 피하는 대체 아이디어나 기획서 본문은 만들지 않아요."],
  ["특허 침해 여부도 알려 주나요?", "아니요. 아이디어 단계의 유사 사례 탐색과 중복 위험 스크리닝이에요. 신규성·진보성·침해에 관한 법률 의견이 아니에요."],
  ["어떤 자료를 넣을 수 있나요?", "자유 서술 아이디어와 기획서 파일(PDF·HWP·HWPX·DOCX 등), 공모전 요강 URL이나 파일을 넣을 수 있어요."],
  ["검증에는 얼마나 걸리나요?", "검색과 재평가 과정에 따라 다르지만 보통 수 분이 걸려요. 진행 단계는 화면에서 실시간으로 볼 수 있어요."],
  ["결과를 그대로 믿어도 되나요?", "판단마다 근거 원문과 인용 구간, 검색 범위, 평가자 불일치를 함께 보여 줘요. 확인할 수 있는 만큼만 말하도록 설계했어요."],
];

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function introSeen(): boolean {
  try {
    return sessionStorage.getItem("bp-intro") === "1";
  } catch {
    return false;
  }
}

export function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const navigate = useNavigate();
  const { user, demo, startDemo } = useAuth();
  const [motion] = useState(() => !reducedMotion());
  const [loading, setLoading] = useState(() => motion && !introSeen());
  const [active, setActive] = useState(0);
  const [orbit, setOrbit] = useState(0);
  const [stage, setStage] = useState(0);
  const [shot, setShot] = useState(0);
  const [paused, setPaused] = useState(false);
  const startPath = user || demo ? "/new" : "/login";

  const enterDemo = () => {
    startDemo();
    navigate("/checks");
  };

  useEffect(() => {
    document.title = "브레인파트너 | 내 아이디어, 근거로 판단해요";
  }, []);

  // 부드러운 스크롤. 동작 줄이기 설정이면 쓰지 않는다.
  useEffect(() => {
    if (!motion) return;
    const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.9 });
    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    const raf = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(raf);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [motion]);

  // 인트로 로더: 스티커가 붙고 숫자가 차오른 뒤, 막이 위로 걷힌다.
  useLayoutEffect(() => {
    if (!loading) return;
    lenisRef.current?.stop();
    const ctx = gsap.context(() => {
      const count = { v: 0 };
      const tl = gsap.timeline({
        onComplete: () => {
          try {
            sessionStorage.setItem("bp-intro", "1");
          } catch {
            /* 저장하지 못해도 다음에 인트로를 한 번 더 볼 뿐이다 */
          }
          setLoading(false);
          lenisRef.current?.start();
        },
      });
      tl.from(".lp-loader .lp-sticker", {
        scale: 0,
        rotate: () => gsap.utils.random(-90, 90),
        duration: 0.55,
        ease: "back.out(2.2)",
        stagger: { each: 0.07, from: "random" },
      })
        .from(".lp-loader-mark", { clipPath: "inset(0 100% 0 0)", duration: 1.1, ease: "power2.inOut" }, 0.2)
        .to(
          count,
          {
            v: 100,
            duration: 1.8,
            ease: "power2.inOut",
            onUpdate: () => {
              if (counterRef.current) counterRef.current.textContent = `${Math.round(count.v)}%`;
            },
          },
          0.15,
        )
        .to(".lp-loader .lp-sticker", {
          scale: 0,
          rotate: "+=65",
          duration: 0.35,
          ease: "back.in(2)",
          stagger: { each: 0.03, from: "edges" },
        })
        .to(".lp-loader-center", { y: -30, opacity: 0, duration: 0.3 }, "<")
        .to(".lp-loader", { yPercent: -100, duration: 1, ease: "power4.inOut" }, "-=0.1")
        .from(".lp-hero-copy > *", { y: 60, opacity: 0, duration: 0.8, ease: "power3.out", stagger: 0.08 }, "-=0.45")
        .from(".lp-hero-mascot", { y: 120, scale: 0.8, duration: 1, ease: "back.out(1.6)" }, "<");
    }, root);
    return () => ctx.revert();
  }, [loading]);

  // 스크롤 연출
  useLayoutEffect(() => {
    if (!motion) return;
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      // 섹션 위치 점
      SECTIONS.forEach((s, i) => {
        ScrollTrigger.create({
          trigger: `#${s.id}`,
          start: "top 55%",
          end: "bottom 55%",
          onToggle: (self) => self.isActive && setActive(i),
        });
      });

      // [1] 히어로: 주황 막이 번지고 큰 글자가 옆으로 흐르며 마스코트가 책상에 앉는다
      const hero = gsap.timeline({
        scrollTrigger: { trigger: "#lp-hero", start: "top top", end: "+=260%", scrub: 0.8, pin: true },
      });
      hero
        .to(".lp-hero-copy", { y: -120, opacity: 0, duration: 0.18 }, 0)
        .to(".lp-scroll-hint", { opacity: 0, duration: 0.05 }, 0)
        .fromTo(".lp-hero-orange", { clipPath: "circle(0% at 50% 60%)" }, { clipPath: "circle(150% at 50% 60%)", duration: 0.35 }, 0.08)
        .fromTo(".lp-big-1", { xPercent: 15 }, { xPercent: -55, duration: 0.9, ease: "none" }, 0.1)
        .fromTo(".lp-big-2", { xPercent: -60 }, { xPercent: 5, duration: 0.9, ease: "none" }, 0.1)
        .to(".lp-hero-mascot", { scale: 0.62, y: () => -window.innerHeight * 0.26, duration: 0.35 }, 0.15)
        .fromTo(".lp-desk", { yPercent: 110 }, { yPercent: 0, duration: 0.25, ease: "power2.out" }, 0.4)
        .fromTo(
          ".lp-hero-mini",
          { xPercent: 260, yPercent: -180, rotate: 20, scale: 0.7, opacity: 0 },
          { keyframes: [
              { xPercent: -10, yPercent: 8, rotate: -4, scale: 1.05, opacity: 1, duration: 0.12 },
              { xPercent: 0, yPercent: 0, rotate: 0, scale: 1, duration: 0.08 },
            ] },
          0.55,
        )
        .from(".lp-hero-caption > *", { y: 40, opacity: 0, stagger: 0.04, duration: 0.15 }, 0.72);

      // [2] 출처 궤도: 스크롤에 따라 고리가 돌고 맨 위 항목이 활성화된다
      const steps = ORBIT.length - 1;
      const orbitTl = gsap.timeline({
        scrollTrigger: {
          trigger: "#lp-orbit",
          start: "top top",
          end: `+=${ORBIT.length * 55}%`,
          scrub: 0.6,
          pin: true,
          snap: { snapTo: 1 / steps, duration: 0.35, ease: "power1.inOut" },
          onUpdate: (self) => setOrbit(Math.round(self.progress * steps)),
        },
      });
      orbitTl
        .to(".lp-ring", { rotate: -(360 / ORBIT.length) * steps, ease: "none" }, 0)
        .to(".lp-ring-item-inner", { rotate: (360 / ORBIT.length) * steps, ease: "none" }, 0);

      // [3] Check Now: 글자가 아래에서 솟고 카드가 차례로 올라온다
      gsap.from(".lp-check-title span", {
        yPercent: 110,
        rotate: 6,
        duration: 0.9,
        ease: "power4.out",
        stagger: 0.05,
        scrollTrigger: { trigger: ".lp-check-title", start: "top 85%", toggleActions: "play none none reverse" },
      });
      gsap.from(".lp-card", {
        y: 80,
        opacity: 0,
        duration: 0.8,
        ease: "power3.out",
        stagger: 0.08,
        scrollTrigger: { trigger: ".lp-cards", start: "top 80%", toggleActions: "play none none reverse" },
      });
      gsap.from(".lp-kw", {
        scale: 0.6,
        opacity: 0,
        duration: 0.5,
        ease: "back.out(2)",
        stagger: { each: 0.03, from: "random" },
        scrollTrigger: { trigger: ".lp-keywords", start: "top 85%", toggleActions: "play none none reverse" },
      });
      // 흐르는 띠는 스크롤 속도에 따라 살짝 기운다
      ScrollTrigger.create({
        trigger: ".lp-bands",
        start: "top bottom",
        end: "bottom top",
        onUpdate: (self) => {
          const skew = gsap.utils.clamp(-8, 8, self.getVelocity() / -300);
          gsap.to(".lp-band-track", { skewX: skew, duration: 0.4, overwrite: true });
        },
      });

      // [4] 접수 → 판독 과정: 단어가 차오르고, 이어서 마스코트가 9단계 선로를 달린다
      const story = gsap.timeline({
        scrollTrigger: {
          trigger: "#lp-story",
          start: "top top",
          end: "+=420%",
          scrub: 0.6,
          pin: true,
          onUpdate: (self) => {
            const p = gsap.utils.clamp(0, 1, (self.progress - 0.42) / 0.55);
            setStage(Math.min(STAGES.length - 1, Math.floor(p * STAGES.length)));
          },
        },
      });
      story
        .to(".lp-w", { color: "var(--lp-ink)", stagger: 0.05, duration: 0.05 }, 0)
        .from(".lp-story-sub", { y: 30, opacity: 0, duration: 0.08 }, 0.3)
        .to(".lp-story-lines", { yPercent: -40, opacity: 0, duration: 0.1 }, 0.38)
        .from(".lp-track", { yPercent: 30, opacity: 0, duration: 0.08 }, 0.4)
        .fromTo(".lp-rider", { left: "0%" }, { left: "100%", ease: "none", duration: 0.55 }, 0.44)
        .fromTo(".lp-track-fill", { scaleX: 0 }, { scaleX: 1, ease: "none", duration: 0.55 }, 0.44);

      // [5] 요소별 겹침 데모: 보이는 동안 조각을 뺐다 다시 넣기를 반복한다
      const demo = gsap.timeline({ repeat: -1, repeatDelay: 1.2, repeatRefresh: true, paused: true });
      demo
        .to(".lp-demo-chip", { y: -18, rotate: 8, scale: 1.08, duration: 0.35, ease: "power2.out" }, 0.6)
        .to(".lp-demo-chip", { x: () => demoOffset().x, y: () => demoOffset().y, rotate: -4, duration: 0.7, ease: "power3.inOut" })
        .to(".lp-demo-chip", { scale: 1, rotate: 0, duration: 0.2 })
        .add(() => document.querySelector(".lp-demo")?.classList.add("is-off"))
        .to(".lp-demo-count", { innerText: 2, snap: { innerText: 1 }, duration: 0.6, ease: "power2.out" }, "<")
        .to({}, { duration: 2.2 })
        .add(() => document.querySelector(".lp-demo")?.classList.remove("is-off"))
        .to(".lp-demo-chip", { x: 0, y: 0, duration: 0.7, ease: "power3.inOut" })
        .to(".lp-demo-count", { innerText: 5, snap: { innerText: 1 }, duration: 0.6 }, "<");
      ScrollTrigger.create({
        trigger: "#lp-blocks",
        start: "top 70%",
        end: "bottom 20%",
        onToggle: (self) => (self.isActive ? demo.play() : demo.pause()),
      });

      // [6] 결과 화면: 스티커가 튀어나온다
      gsap.from(".lp-result .lp-sticker", {
        scale: 0,
        rotate: -120,
        duration: 0.7,
        ease: "back.out(2.4)",
        stagger: 0.1,
        scrollTrigger: { trigger: ".lp-result", start: "top 60%", toggleActions: "play none none reverse" },
      });
      gsap.from(".lp-result-title span", {
        yPercent: 100,
        duration: 0.9,
        ease: "power4.out",
        stagger: 0.06,
        scrollTrigger: { trigger: ".lp-result", start: "top 70%", toggleActions: "play none none reverse" },
      });

      // [7] 판단 원칙: 배경이 주황으로 바뀌고 카드가 한 장씩 쌓인다
      mm.add("(min-width: 768px)", () => {
        const cards = gsap.utils.toArray<HTMLElement>(".lp-pcard");
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: "#lp-principles",
            start: "top top",
            end: `+=${cards.length * 70}%`,
            scrub: 0.6,
            pin: true,
            invalidateOnRefresh: true,
          },
        });
        cards.forEach((c, i) => {
          if (i === 0) return;
          tl.fromTo(c, { y: () => window.innerHeight, rotate: i % 2 ? 5 : -5 }, { y: 0, rotate: i % 2 ? 1 : -1, ease: "power2.out" });
          tl.to(cards.slice(0, i), { scale: (k) => 1 - (i - k) * 0.04, yPercent: (k) => -(i - k) * 4, ease: "none" }, "<");
        });
      });
      mm.add("(max-width: 767px)", () => {
        gsap.utils.toArray<HTMLElement>(".lp-pcard").forEach((c) =>
          gsap.from(c, { y: 60, opacity: 0, duration: 0.7, scrollTrigger: { trigger: c, start: "top 85%" } }),
        );
      });

      // 배경색 전환은 원칙 섹션 고정(pin) 뒤에 만들어야 고정 구간 길이가 반영된다.
      // 선택자는 root 안쪽만 찾으므로 root 자신은 요소로 넘긴다.
      const page = root.current;
      gsap.to(page, {
        backgroundColor: "#F97316",
        ease: "none",
        scrollTrigger: { trigger: "#lp-principles", start: "top 80%", end: "top 20%", scrub: true },
      });
      gsap.to(page, {
        backgroundColor: "#FAFAF7",
        ease: "none",
        immediateRender: false,
        scrollTrigger: { trigger: "#lp-numbers", start: "top 90%", end: "top 40%", scrub: true },
      });
      // [8] 숫자는 차오르고, 마지막 마스코트는 날아든다
      gsap.utils.toArray<HTMLElement>(".lp-num-n").forEach((el) => {
        gsap.from(el, {
          innerText: 0,
          snap: { innerText: 1 },
          duration: 1.4,
          ease: "power2.out",
          scrollTrigger: { trigger: el, start: "top 85%", toggleActions: "play none none reverse" },
        });
      });
      gsap.fromTo(
        ".lp-cta-mascot",
        { xPercent: 120, yPercent: -70, rotate: 20, scale: 0.72, opacity: 0 },
        {
          keyframes: [
            { xPercent: -8, yPercent: 4, rotate: -4, scale: 1.05, opacity: 1, duration: 0.55, ease: "power2.out" },
            { xPercent: 0, yPercent: 0, rotate: 0, scale: 1, duration: 0.5, ease: "power2.inOut" },
          ],
          scrollTrigger: { trigger: ".lp-cta", start: "top 70%", toggleActions: "play none none reverse" },
        },
      );
    }, root);
    return () => ctx.revert();
  }, [motion]);

  // 결과 화면 자동 넘김
  useEffect(() => {
    if (paused || !motion) return;
    const t = setInterval(() => setShot((s) => (s + 1) % SHOTS.length), 3200);
    return () => clearInterval(t);
  }, [paused, motion]);

  // 따라다니는 커서(마우스 기기에서만)
  useEffect(() => {
    if (!motion || !window.matchMedia("(pointer: fine)").matches) return;
    const el = document.querySelector<HTMLElement>(".lp-cursor");
    if (!el) return;
    const x = gsap.quickTo(el, "x", { duration: 0.35, ease: "power3" });
    const y = gsap.quickTo(el, "y", { duration: 0.35, ease: "power3" });
    const move = (e: PointerEvent) => {
      x(e.clientX);
      y(e.clientY);
      el.classList.toggle("is-hover", !!(e.target as HTMLElement).closest("a, button, summary"));
    };
    window.addEventListener("pointermove", move);
    el.classList.add("is-on");
    return () => window.removeEventListener("pointermove", move);
  }, [motion]);

  const goTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (lenisRef.current) lenisRef.current.scrollTo(el, { duration: 1.2 });
    else el.scrollIntoView();
  };

  return (
    <div ref={root} className={`lp-page${motion ? " lp-motion" : ""}`}>
      <a className="lp-skip" href="#lp-main">
        본문으로 건너뛰기
      </a>

      {loading && (
        <div className="lp-loader" aria-hidden>
          <div className="lp-grid-paper" />
          <Sticker kind="patent" style={{ left: "7%", top: "22%", rotate: "-12deg" }} />
          <Sticker kind="face" style={{ left: "14%", top: "52%", rotate: "8deg" }} />
          <Sticker kind="paper" style={{ left: "4%", top: "70%", rotate: "-6deg" }} />
          <Sticker kind="burst" style={{ left: "28%", top: "66%", rotate: "10deg" }} />
          <Sticker kind="bulb" style={{ right: "18%", top: "18%", rotate: "14deg" }} />
          <Sticker kind="award" style={{ right: "7%", top: "38%", rotate: "-8deg" }} />
          <Sticker kind="tape" style={{ right: "22%", top: "70%", rotate: "-10deg" }} />
          <Sticker kind="evidence" style={{ right: "5%", top: "64%" }} />
          <div className="lp-loader-center">
            <p className="lp-loader-tag">✦ Evidence, not opinion ✦</p>
            <p className="lp-loader-mark">BrainPartner</p>
            <span ref={counterRef} className="lp-loader-count">
              0%
            </span>
          </div>
        </div>
      )}

      <div className="lp-cursor" aria-hidden />

      <SiteHeader />

      <nav className="lp-dots" aria-label="섹션 이동">
        {SECTIONS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className={i === active ? "is-active" : undefined}
            aria-label={s.label}
            aria-current={i === active ? "true" : undefined}
            onClick={() => goTo(s.id)}
          >
            <span>{s.label}</span>
          </button>
        ))}
      </nav>

      <main id="lp-main">
        {/* [1] 히어로 */}
        <section id="lp-hero" className="lp-hero">
          <div className="lp-grid-paper lp-grid-soft" />
          <div className="lp-hero-orange">
            <p className="lp-big lp-big-1">Evidence Over Opinion</p>
            <p className="lp-big lp-big-2">Proof Before Pitch</p>
          </div>
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">근거 기반 아이디어 판단</p>
            <h1 className="lp-hero-title">
              Idea <em>Check-in</em>
            </h1>
            <p className="lp-hero-sub">
              내 아이디어, <strong>근거로</strong> 판단해요.
            </p>
          </div>
          <div className="lp-hero-mascot">
            <Mascot title="브레인파트너 마스코트 브니" />
          </div>
          <div className="lp-hero-mini" aria-hidden>
            <Mascot hold="stamp" mood="wow" />
          </div>
          <div className="lp-desk" aria-hidden>
            <Sticker kind="check" style={{ left: "10%", top: "18%", rotate: "-10deg" }} />
            <Sticker kind="tape" style={{ left: "36%", top: "44%", rotate: "4deg" }} />
            <Sticker kind="patent" style={{ right: "10%", top: "20%", rotate: "8deg" }} />
          </div>
          <div className="lp-hero-caption">
            <p>아이디어를 판독하는</p>
            <p>
              <strong>근거 파트너</strong>, 브레인파트너
            </p>
          </div>
          <div className="lp-scroll-hint" aria-hidden>
            <span className="lp-wheel" />
            Scroll
          </div>
        </section>

        {/* [2] 출처 궤도 */}
        <section id="lp-orbit" className="lp-orbit">
          <div className="lp-orbit-head">
            <p className="lp-eyebrow">검증 결과 8가지</p>
            <h2 className="lp-h2">
              What Should
              <br />
              We Check?
            </h2>
          </div>
          <div className="lp-orbit-stage">
            <div className="lp-ring">
              {ORBIT.map((o, i) => (
                <div
                  key={o.en}
                  className={`lp-ring-item${i === orbit ? " is-active" : ""}`}
                  style={{ "--a": `${(360 / ORBIT.length) * i}deg` } as React.CSSProperties}
                >
                  <div className="lp-ring-item-inner">
                    <Sticker kind={o.icon} />
                    <span>{o.label}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="lp-orbit-center">
              <Mascot className="lp-float" />
              <div className="lp-sign" aria-live="polite">
                <strong key={ORBIT[orbit].en} className="lp-sign-word">
                  {ORBIT[orbit].en}
                </strong>
                <span>{ORBIT[orbit].desc}</span>
              </div>
            </div>
          </div>
        </section>

        {/* [3] Check Now */}
        <section id="lp-check" className="lp-check">
          <p className="lp-eyebrow">필요한 판단만 골라</p>
          <h2 className="lp-check-title" aria-label="Check Now">
            {"Check Now".split("").map((ch, i) => (
              <span key={i} aria-hidden>
                {ch === " " ? " " : ch}
              </span>
            ))}
          </h2>
          <div className="lp-cards">
            {CARDS.map((c, i) => (
              <article key={c.title} className="lp-card">
                <p className="lp-card-tag">{c.tag}</p>
                <h3>{c.title}</h3>
                <p>{c.desc}</p>
                <Sticker kind={c.icon} className="lp-card-icon" style={{ animationDuration: `${2.6 + (i % 4) * 0.4}s` }} />
              </article>
            ))}
          </div>

          <div className="lp-keywords">
            <p className="lp-eyebrow">Idea Keywords</p>
            <ul>
              {KEYWORDS.map(([k, b]) => (
                <li key={k} className="lp-kw">
                  {k}
                  {b && <em className={`lp-kw-${b}`}>{b}</em>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="lp-bands" aria-hidden>
          <div className="lp-band lp-band-dark">
            <div className="lp-band-track">
              {Array.from({ length: 2 }, (_, k) => (
                <span key={k}>
                  근거 기반 ✦ 원문 대조 ✦ 판단 유보 ✦ 출처별 판단 ✦ 공모전 모의 평가 ✦ 요소별 겹침 ✦&nbsp;
                </span>
              ))}
            </div>
          </div>
          <div className="lp-band lp-band-orange">
            <div className="lp-band-track lp-band-reverse">
              {Array.from({ length: 2 }, (_, k) => (
                <span key={k}>Evidence First ✦ Proof Over Opinion ✦ Idea Check-in ✦ BrainPartner ✦&nbsp;</span>
              ))}
            </div>
          </div>
        </div>

        {/* [4] 접수 → 판독 과정 */}
        <section id="lp-story" className="lp-story">
          <div className="lp-story-stage">
            <div className="lp-story-lines">
              <p className="lp-story-big">
                {"Your idea has been received.".split(" ").map((w, i) => (
                  <span key={i} className="lp-w">
                    {w}{" "}
                  </span>
                ))}
              </p>
              <p className="lp-story-sub">당신의 아이디어, 지금 판독을 시작합니다.</p>
            </div>
            <div className="lp-track">
              <p className="lp-eyebrow">판독 과정</p>
              <h2 className="lp-h2">Process</h2>
              <div className="lp-track-line">
                <div className="lp-track-fill" />
                {STAGES.map(([name], i) => (
                  <span
                    key={name}
                    className={`lp-node${i <= stage ? " is-done" : ""}`}
                    style={{ left: `${(i / (STAGES.length - 1)) * 100}%` }}
                  >
                    {i + 1}
                  </span>
                ))}
                <div className="lp-rider">
                  <Mascot hold="none" className="lp-bump" />
                  <span className="lp-board" />
                </div>
              </div>
              <div className="lp-stage-caption" aria-live="polite">
                <strong>
                  STEP {String(stage + 1).padStart(2, "0")} · {STAGES[stage][0]}
                </strong>
                <span>{STAGES[stage][1]}</span>
              </div>
              <ol className="lp-stage-list">
                {STAGES.map(([name, desc]) => (
                  <li key={name}>
                    <strong>{name}</strong> {desc}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* [5] 요소별 겹침 데모 */}
        <section id="lp-blocks" className="lp-blocks">
          <div className="lp-blocks-copy">
            <p className="lp-eyebrow">요소별 겹침</p>
            <h2 className="lp-h2">
              Pull a Block,
              <br />
              See Why
            </h2>
            <p className="lp-lead">
              아이디어를 블록처럼 나눠 한 조각씩 빼 보세요. 어떤 요소 때문에 특허와 겹쳤는지 바로 보여요. 답을 알려 주는
              대신, 직접 실험해서 찾게 해요.
            </p>
          </div>
          <div className="lp-demo" aria-label="요소별 겹침 예시 화면">
            <div className="lp-demo-tray">
              꾸러미 <span className="lp-demo-slot" />
            </div>
            <div className="lp-demo-stack">
              <div className="lp-demo-hat">아이디어</div>
              <div className="lp-demo-row" style={{ "--c": "#7C5CFF" } as React.CSSProperties}>
                <b>누구를 위해</b>
                <span className="lp-demo-pill">시각장애인</span>
              </div>
              <div className="lp-demo-row" style={{ "--c": "#EA580C" } as React.CSSProperties}>
                <b>무엇으로</b>
                <span className="lp-demo-pill lp-demo-chip">카메라</span>
                <span className="lp-demo-pill">진동 모터</span>
              </div>
              <div className="lp-demo-row" style={{ "--c": "#16A34A" } as React.CSSProperties}>
                <b>무엇이 다른가</b>
                <span className="lp-demo-pill">사물 종류 구분</span>
              </div>
            </div>
            <div className="lp-demo-result">
              <p>
                겹치는 특허 <strong className="lp-demo-count">5</strong>건 <span>/ 5건</span>
              </p>
              <ul>
                {["카메라 영상 분석 보행 보조 (예시)", "영상 인식 지팡이 (예시)", "촬영 모듈 장애물 감지 (예시)", "진동 알림 지팡이 (예시)", "시각장애인 보행 안내 (예시)"].map(
                  (t, i) => (
                    <li key={t} className={i < 3 ? "lp-demo-cam" : undefined}>
                      <span>{t}</span>
                      <i />
                    </li>
                  ),
                )}
              </ul>
            </div>
          </div>
        </section>

        {/* [6] 결과 화면 */}
        <section id="lp-result" className="lp-result">
          <Sticker kind="evidence" className="lp-float-slow" style={{ left: "6%", top: "10%" }} />
          <Sticker kind="burst" className="lp-spin" style={{ right: "8%", top: "12%" }} />
          <Sticker kind="face" className="lp-float" style={{ left: "10%", bottom: "12%", rotate: "-8deg" }} />
          <Sticker kind="tape" className="lp-float-slow" style={{ right: "6%", bottom: "14%", rotate: "6deg" }} />
          <p className="lp-eyebrow">이렇게 검증 결과를 보여드려요</p>
          <h2 className="lp-result-title" aria-label="Pick up your result">
            {"Pick up your result".split(" ").map((w) => (
              <span key={w}>{w}&nbsp;</span>
            ))}
          </h2>
          <div className="lp-filters" role="tablist" aria-label="결과 화면">
            {SHOTS.map((s, i) => (
              <button
                key={s.src}
                type="button"
                role="tab"
                aria-selected={i === shot}
                onClick={() => {
                  setShot(i);
                  setPaused(true);
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="lp-flow" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
            {SHOTS.map((s, i) => {
              let off = i - shot;
              if (off > SHOTS.length / 2) off -= SHOTS.length;
              if (off < -SHOTS.length / 2) off += SHOTS.length;
              return (
                <figure
                  key={s.src}
                  className="lp-flow-item"
                  style={{ "--off": off, "--abs": Math.abs(off) } as React.CSSProperties}
                  aria-hidden={off !== 0}
                  onClick={() => setShot(i)}
                >
                  <img src={s.src} alt={`${s.label} 화면`} loading="lazy" />
                </figure>
              );
            })}
          </div>
        </section>

        {/* [7] 판단 원칙 */}
        <section id="lp-principles" className="lp-principles">
          <div className="lp-principles-head">
            <p className="lp-eyebrow">브레인파트너의 판단 원칙</p>
            <h2 className="lp-h2">
              Why Trust
              <br />
              Our Check?
            </h2>
          </div>
          <div className="lp-pstack">
            {PRINCIPLES.map(([title, quote], i) => (
              <article key={title} className="lp-pcard" style={{ zIndex: i + 1 }}>
                <span className="lp-pnum">{i + 1}</span>
                <h3>{title}</h3>
                <p>{quote}</p>
              </article>
            ))}
          </div>
        </section>

        {/* [8] 숫자·FAQ·마무리 */}
        <section id="lp-numbers" className="lp-numbers">
          {NUMBERS.map((n) => (
            <div key={n.label}>
              <p>
                <span className="lp-num-n">{n.n}</span>
                <small>{n.unit}</small>
              </p>
              <span>{n.label}</span>
            </div>
          ))}
        </section>

        <section id="lp-faq" className="lp-faq">
          <p className="lp-eyebrow">자주 묻는 질문</p>
          <h2 className="lp-h2">FAQ</h2>
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>

        <section className="lp-cta">
          <div className="lp-cta-mascot">
            <Mascot hold="magnifier" />
          </div>
          <h2>
            Start
            <br />
            Checking
          </h2>
          <p>아이디어 하나면 충분해요. 근거는 브레인파트너가 찾을게요.</p>
          {user || demo ? (
            <button type="button" className="lp-btn lp-btn-dark lp-btn-lg" onClick={() => navigate(startPath)}>
              내 아이디어 검증하기 →
            </button>
          ) : env.loginEnabled ? (
            <div className="lp-cta-actions">
              <button type="button" className="lp-btn lp-btn-dark lp-btn-lg" onClick={enterDemo}>
                기능 둘러보기 →
              </button>
              <button type="button" className="lp-btn lp-btn-ghost lp-btn-lg" onClick={() => navigate("/login")}>
                로그인하고 시작하기
              </button>
            </div>
          ) : (
            <button type="button" className="lp-btn lp-btn-dark lp-btn-lg" onClick={enterDemo}>
              기능 둘러보기 →
            </button>
          )}
        </section>
      </main>

      <footer className="lp-footer">
        <p>
          <img src="/favicon.svg" alt="" width={24} height={24} /> 브레인파트너
        </p>
        <p>
          본 서비스는 아이디어 단계의 유사 사례 탐색과 중복 위험 스크리닝이며, 특허의 신규성·진보성·침해 여부에 관한 법률
          의견이나 실제 공모전 결과를 보장하지 않습니다.
        </p>
      </footer>
    </div>
  );
}

/** 데모 조각이 꾸러미 빈칸까지 가는 거리 */
function demoOffset() {
  const chip = document.querySelector(".lp-demo-chip")?.getBoundingClientRect();
  const slot = document.querySelector(".lp-demo-slot")?.getBoundingClientRect();
  const el = document.querySelector(".lp-demo-chip");
  if (!chip || !slot || !el) return { x: 0, y: 0 };
  // 현재 이동량을 빼고 원래 자리 기준으로 계산한다.
  const x0 = Number(gsap.getProperty(el, "x")) || 0;
  const y0 = Number(gsap.getProperty(el, "y")) || 0;
  return { x: slot.left - chip.left + x0, y: slot.top - chip.top + y0 };
}

export default LandingPage;
