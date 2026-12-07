"use client";

// Throwaway screenshot page — just the dapple background pattern, boosted in
// contrast, with nothing else on screen. Not linked from anywhere; delete
// this branch once the screenshot is taken.

import { useEffect, useRef } from "react";

const DAPPLE_PIXEL = 5; // px grid cell — smaller = finer dither
const DAPPLE_DOT = 3.25; // px drawn dot — just a touch bolder than the site's 3
const DAPPLE_SCALE = 0.03; // noise units per cell — sets blob size
const DAPPLE_LO = 0.48; // just a touch lower than the site's 0.5
const DAPPLE_HI = 0.7;
const PEAK_LIGHT = 0.2; // up from the site's 0.09, but nowhere near the first pass's 0.4
const PEAK_DARK = 0.16;
const NOISE_Z_SPEED = 0.1;
const NOISE_DRIFT_X = 0.01;
const NOISE_DRIFT_Y = 0.006;
const FPS_CAP = 30;
const FADE_IN_MS = 900;

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
    (n) => (n + 0.5) / 16,
);

const darkRGB: [number, number, number] = [245, 245, 245];
const lightRGB: [number, number, number] = [23, 23, 23];

function makeNoise3D() {
    const perm = new Uint8Array(256);
    for (let i = 0; i < 256; i++) perm[i] = i;
    for (let i = 255; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        const tmp = perm[i];
        perm[i] = perm[j];
        perm[j] = tmp;
    }
    const p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];

    const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (a: number, b: number, t: number) => a + t * (b - a);
    const grad = (hash: number, x: number, y: number, z: number) => {
        const h = hash & 15;
        const u = h < 8 ? x : y;
        const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
        return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
    };

    return (x: number, y: number, z: number) => {
        const xi = Math.floor(x) & 255;
        const yi = Math.floor(y) & 255;
        const zi = Math.floor(z) & 255;
        const xf = x - Math.floor(x);
        const yf = y - Math.floor(y);
        const zf = z - Math.floor(z);
        const u = fade(xf);
        const v = fade(yf);
        const w = fade(zf);
        const a = p[xi] + yi;
        const aa = p[a] + zi;
        const ab = p[a + 1] + zi;
        const b = p[xi + 1] + yi;
        const ba = p[b] + zi;
        const bb = p[b + 1] + zi;
        return lerp(
            lerp(
                lerp(grad(p[aa], xf, yf, zf), grad(p[ba], xf - 1, yf, zf), u),
                lerp(
                    grad(p[ab], xf, yf - 1, zf),
                    grad(p[bb], xf - 1, yf - 1, zf),
                    u,
                ),
                v,
            ),
            lerp(
                lerp(
                    grad(p[aa + 1], xf, yf, zf - 1),
                    grad(p[ba + 1], xf - 1, yf, zf - 1),
                    u,
                ),
                lerp(
                    grad(p[ab + 1], xf, yf - 1, zf - 1),
                    grad(p[bb + 1], xf - 1, yf - 1, zf - 1),
                    u,
                ),
                v,
            ),
            w,
        );
    };
}

export default function DotsExportPage() {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const noise = makeNoise3D();
        let cols = 0;
        let rows = 0;
        let cssW = 0;
        let cssH = 0;
        let fadeStartMs = 0;

        const isDark = () => document.documentElement.classList.contains("dark");
        const targetRGB = () => (isDark() ? darkRGB : lightRGB);
        const color: [number, number, number] = [...targetRGB()];

        const setup = () => {
            cssW = window.innerWidth;
            cssH = window.innerHeight;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.floor(cssW * dpr);
            canvas.height = Math.floor(cssH * dpr);
            canvas.style.width = `${cssW}px`;
            canvas.style.height = `${cssH}px`;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            cols = Math.ceil(cssW / DAPPLE_PIXEL) + 1;
            rows = Math.ceil(cssH / DAPPLE_PIXEL) + 1;
        };

        const render = (nowMs: number) => {
            const t = nowMs * 0.001;
            const tgt = targetRGB();
            for (let i = 0; i < 3; i++) color[i] += (tgt[i] - color[i]) * 0.08;

            const breathe = 0.7 + 0.3 * Math.sin(t * 0.3);
            let peak = (isDark() ? PEAK_DARK : PEAK_LIGHT) * breathe;

            if (fadeStartMs === 0) fadeStartMs = nowMs;
            const f = Math.min(1, (nowMs - fadeStartMs) / FADE_IN_MS);
            peak *= 1 - (1 - f) ** 3;

            const z = t * NOISE_Z_SPEED;
            const driftX = t * NOISE_DRIFT_X;
            const driftY = t * NOISE_DRIFT_Y;

            ctx.clearRect(0, 0, cssW, cssH);
            ctx.fillStyle = `rgb(${color[0] | 0}, ${color[1] | 0}, ${color[2] | 0})`;
            ctx.globalAlpha = peak;

            const span = DAPPLE_HI - DAPPLE_LO;
            const fixedOff = (DAPPLE_PIXEL - DAPPLE_DOT) / 2;

            for (let r = 0; r < rows; r++) {
                const ny = r * DAPPLE_SCALE + driftY;
                const row4 = (r & 3) * 4;
                for (let c = 0; c < cols; c++) {
                    const nx = c * DAPPLE_SCALE + driftX;
                    const v = (noise(nx, ny, z) + 1) * 0.5;
                    if (v <= DAPPLE_LO + span * BAYER4[row4 + (c & 3)]) continue;
                    ctx.fillRect(
                        c * DAPPLE_PIXEL + fixedOff,
                        r * DAPPLE_PIXEL + fixedOff,
                        DAPPLE_DOT,
                        DAPPLE_DOT,
                    );
                }
            }
            ctx.globalAlpha = 1;
        };

        setup();
        let raf = 0;
        let last = 0;
        const frameInterval = 1000 / FPS_CAP;
        const loop = (now: number) => {
            raf = requestAnimationFrame(loop);
            if (now - last < frameInterval) return;
            last = now;
            render(now);
        };
        const onResize = () => setup();
        window.addEventListener("resize", onResize);
        raf = requestAnimationFrame(loop);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener("resize", onResize);
        };
    }, []);

    return (
        <div className="fixed inset-0 z-0 bg-white dark:bg-night">
            <canvas ref={canvasRef} aria-hidden className="fixed inset-0" />
        </div>
    );
}
