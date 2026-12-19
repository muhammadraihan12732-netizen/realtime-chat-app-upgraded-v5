"use client";

import { motion, type HTMLMotionProps, type Variants } from "framer-motion";
import { useMemo } from "react";
import { easeOut } from "./presets";

/**
 * Container + item: item masuk berurutan (opacity + translateY).
 * Item yang di-mount BELAKANGAN (mis. kartu baru) mewarisi state "show" dari container dan tetap beranimasi masuk.
 */
interface ContainerOpts {
  stagger?: number;
  delay?: number;
  /** true → mulai saat container masuk viewport. */
  inView?: boolean;
}

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: easeOut } },
};

const liftHover = { y: -3, transition: { duration: 0.18 } };

function useContainer({ stagger = 0.06, delay = 0, inView = false }: ContainerOpts) {
  const variants = useMemo<Variants>(
    () => ({ hidden: {}, show: { transition: { staggerChildren: stagger, delayChildren: delay } } }),
    [stagger, delay]
  );
  return inView
    ? ({ variants, initial: "hidden", whileInView: "show", viewport: { once: true, amount: 0.15 } } as const)
    : ({ variants, initial: "hidden", animate: "show" } as const);
}

type Omitted = "variants" | "initial" | "animate" | "whileInView";

export function Stagger({ stagger, delay, inView, ...rest }: Omit<HTMLMotionProps<"div">, Omitted> & ContainerOpts) {
  const c = useContainer({ stagger, delay, inView });
  return <motion.div {...c} {...rest} />;
}

export function StaggerList({ stagger, delay, inView, ...rest }: Omit<HTMLMotionProps<"ul">, Omitted> & ContainerOpts) {
  const c = useContainer({ stagger, delay, inView });
  return <motion.ul {...c} {...rest} />;
}

export function StaggerBody({ stagger, delay, inView, ...rest }: Omit<HTMLMotionProps<"tbody">, Omitted> & ContainerOpts) {
  const c = useContainer({ stagger, delay, inView });
  return <motion.tbody {...c} {...rest} />;
}

export function StaggerItem({ lift, ...rest }: Omit<HTMLMotionProps<"div">, "variants"> & { lift?: boolean }) {
  return <motion.div variants={itemVariants} whileHover={lift ? liftHover : undefined} {...rest} />;
}

export function StaggerLi({ lift, ...rest }: Omit<HTMLMotionProps<"li">, "variants"> & { lift?: boolean }) {
  return <motion.li variants={itemVariants} whileHover={lift ? liftHover : undefined} {...rest} />;
}

export function StaggerTr(props: Omit<HTMLMotionProps<"tr">, "variants">) {
  return <motion.tr variants={itemVariants} {...props} />;
}
