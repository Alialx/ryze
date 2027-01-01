"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useInView, useMotionValue, useReducedMotion, useTransform, type MotionValue, type Transition, type Variants } from "motion/react";
import { motionTokens } from "../lib/motion-tokens";
import styles from "./animated-counter.module.css";

export interface AnimatedCounterProps {
  value: number; label?: string; prefix?: string; suffix?: string; decimals?: number;
  /** Roll every digit up from zero the first time the counter scrolls into view. */
  animateOnView?: boolean;
  /** Formatting locale. Fixed by default so server and client render the same digits. */
  locale?: string;
  /** Override both wheel and column motion when this number moves with a faster control. */
  transition?: Transition;
}

type Part = { key: string; digit: number; order: number } | { key: string; text: string };

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const rise: Variants = { hidden: { opacity: 0, y: "0.3em", filter: `blur(${motionTokens.blur.soft}px)` }, shown: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: motionTokens.duration.standard, ease: [...motionTokens.ease.enter] } }, gone: { opacity: 0, y: "-0.3em", filter: `blur(${motionTokens.blur.subtle}px)`, transition: { duration: motionTokens.duration.fast, ease: [...motionTokens.ease.standard] } } };
const fade: Variants = { hidden: { opacity: 0, y: 0, filter: "blur(0px)" }, shown: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: motionTokens.duration.instant } }, gone: { opacity: 0, y: 0, filter: "blur(0px)", transition: { duration: motionTokens.duration.instant } } };
const reveal = motionTokens.spring.smooth;

/** Split a formatted number into columns keyed by place value, so 999 → 1,000 keeps the ones column the ones column. */
function partsFor(value: number, decimals: number, locale: string): Part[] {
  const parts = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, numberingSystem: "latn" }).formatToParts(value);
  let place = parts.reduce((count, part) => count + (part.type === "integer" ? part.value.length : 0), 0);
  let fraction = 0;
  let order = 0;
  return parts.flatMap((part, index): Part[] => {
    if (part.type === "integer") return [...part.value].map(char => ({ key: `i${--place}`, digit: Number(char), order: order++ }));
    if (part.type === "fraction") return [...part.value].map(char => ({ key: `f${fraction++}`, digit: Number(char), order: order++ }));
    return [{ key: part.type === "group" ? `g${place}` : part.type === "decimal" ? "d" : `${part.type}${index}`, text: part.value }];
  });
}

/**
 * One digit on the wheel. Its offset from the wheel position decides where it sits and how visible it is. Only transform
 * and opacity change per frame (no blur filter), so ten glyphs per column stay smooth on every engine; the column's
 * feathered mask softens the edges.
 */
function Glyph({ position, digit, base }: { position: MotionValue<number>; digit: number; base: number }) {
  const offset = useTransform(position, current => ((((digit - current) % base) + base * 1.5) % base) - base / 2);
  const y = useTransform(offset, current => `${current}em`);
  const opacity = useTransform(offset, current => { const distance = Math.abs(current); return distance >= 1 ? 0 : 1 - distance * distance; });
  return <motion.span className={styles.glyph} aria-hidden="true" style={{ y, opacity }}>{digit}</motion.span>;
}

const presence = { initial: { width: 0, opacity: 0 }, animate: { width: "auto", opacity: 1 }, exit: { width: 0, opacity: 0 } };

/** Keep all places moving together through carries, including when a change interrupts a roll. */
export function useRollDirection(value: number) {
  const [last, setLast] = useState({ value, direction: 1 });
  if (last.value !== value) setLast({ value, direction: value < last.value ? -1 : 1 });
  return last.direction;
}

/** Faces for clocks and other wheels that already have a continuous position. */
export function DigitFaces({ position, base = 10 }: { position: MotionValue<number>; base?: number }) {
  return DIGITS.slice(0, base).map(item => <Glyph key={item} position={position} digit={item} base={base} />);
}

type Wheel = { digit: number; target: number; revealed: boolean };

function turn(position: MotionValue<number>, state: Wheel, { digit, direction, reduced, base = 10, delay = 0, transition }: DigitProps) {
  if (state.digit === digit) {
    if (reduced && (position.isAnimating() || position.get() !== state.target)) position.jump(state.target);
    state.revealed = true;
    return;
  }
  state.target += direction < 0 && state.revealed ? -((state.digit - digit + base) % base) : (digit - state.digit + base) % base;
  state.digit = digit;
  if (reduced) position.jump(state.target);
  else animate(position, state.target, state.revealed ? transition ?? motionTokens.spring.smooth : { ...reveal, delay });
  state.revealed = true;
}

interface DigitProps {
  digit: number;
  direction: number;
  reduced: boolean;
  base?: number;
  armed?: boolean;
  delay?: number;
  transition?: Transition;
}

/** Place inside a positioned, masked column. The transparent digit preserves font metrics and provides the readable value. */
export function RollingDigit({ digit, direction, reduced, base = 10, armed = false, delay = 0, transition }: DigitProps) {
  const position = useMotionValue(armed ? 0 : digit);
  const wheel = useRef({ digit: armed ? 0 : digit, target: armed ? 0 : digit, revealed: !armed });
  useEffect(() => {
    if (!armed) turn(position, wheel.current, { digit, direction, reduced, base, delay, transition });
  }, [armed, base, delay, digit, direction, position, reduced, transition]);
  return <><span className={styles.sizer}>{digit}</span><DigitFaces position={position} base={base} /></>;
}

function Column(props: DigitProps) {
  return <motion.span className={styles.column} {...presence} transition={props.reduced ? { duration: 0 } : props.transition ?? motionTokens.spring.morph}>
    <RollingDigit {...props} />
  </motion.span>;
}

export function AnimatedCounter({ value, label, prefix = "", suffix = "", decimals = 0, animateOnView = false, locale = "en-US", transition }: AnimatedCounterProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: .6 });
  const reduceMotion = !!useReducedMotion();
  const direction = useRollDirection(value);
  const parts = partsFor(value, decimals, locale);
  const text = `${prefix}${parts.map(part => "text" in part ? part.text : part.digit).join("")}${suffix}`;
  const armed = animateOnView && !inView;
  return <span ref={ref} className={styles.counter}>
    {label && <span className={styles.label}><span className={styles.labelSwap}><AnimatePresence mode="popLayout" initial={false}><motion.span key={label} className={styles.labelText} variants={reduceMotion ? fade : rise} initial="hidden" animate="shown" exit="gone">{label}</motion.span></AnimatePresence></span></span>}
    <span className={styles.srOnly}>{text}</span>
    <span className={styles.value} aria-hidden="true">
      {prefix && <span className={styles.symbol}>{prefix}</span>}
      <AnimatePresence initial={false}>
        {parts.map(part => "digit" in part
          ? <Column key={part.key} transition={transition} digit={part.digit} direction={direction} armed={armed} delay={0} reduced={reduceMotion} />
          : <motion.span key={part.key} className={styles.symbol} {...presence} transition={reduceMotion ? { duration: 0 } : transition ?? motionTokens.spring.morph}>{part.text}</motion.span>)}
      </AnimatePresence>
      {suffix && <span className={styles.symbol}>{suffix}</span>}
    </span>
  </span>;
}

export default AnimatedCounter;
