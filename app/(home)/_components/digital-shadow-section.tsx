"use client";

import * as React from "react";

type Service = { id: string; name: string; domain: string };
type Broker = { id: string; name: string };

// Mock data
const MOCK_SERVICES: Service[] = [
    { id: "1", name: "Gmail", domain: "gmail.com" },
    { id: "2", name: "LinkedIn", domain: "linkedin.com" },
    { id: "3", name: "Spotify", domain: "spotify.com" },
    { id: "4", name: "Airbnb", domain: "airbnb.com" },
    { id: "5", name: "Amazon", domain: "amazon.com" },
    { id: "6", name: "Netflix", domain: "netflix.com" },
    { id: "7", name: "Twitter/X", domain: "x.com" },
    { id: "8", name: "Instagram", domain: "instagram.com" },
];

const MOCK_BROKERS: Broker[] = [
    { id: "b1", name: "Experian" },
    { id: "b2", name: "Equifax" },
    { id: "b3", name: "TransUnion" },
    { id: "b4", name: "Oracle" },
    { id: "b5", name: "Acxiom" },
    { id: "b6", name: "Epsilon" },
    { id: "b7", name: "CoreLogic" },
    { id: "b8", name: "Infogroup" },
    { id: "b9", name: "Spokeo" },
    { id: "b10", name: "Whitepages" },
    { id: "b11", name: "MyLife" },
    { id: "b12", name: "PeopleFinders" },
];

type NodeType = "user" | "service" | "broker";
type Node = { id: string; label: string; sublabel?: string; x: number; y: number; r: number; type: NodeType };
type Link = { from: string; to: string; kind: "user_service" | "service_broker" };

function seededRand(seed: number) {
    let t = seed + 0x6d2b79f5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Fixed layout in a 800 x 520 viewBox: you in the middle, services on an inner ring, brokers outside
const W = 800;
const H = 520;

function buildGraph(): { nodes: Node[]; links: Link[] } {
    const cx = W / 2;
    const cy = H / 2;
    const user: Node = { id: "you", label: "You", x: cx, y: cy, r: 22, type: "user" };

    const services: Node[] = MOCK_SERVICES.map((s, i) => {
        const a = (i / MOCK_SERVICES.length) * Math.PI * 2 - Math.PI / 2;
        return { id: `svc:${s.id}`, label: s.name, sublabel: s.domain, x: cx + Math.cos(a) * 175, y: cy + Math.sin(a) * 125, r: 9, type: "service" };
    });

    const brokers: Node[] = MOCK_BROKERS.map((b, i) => {
        const a = (i / MOCK_BROKERS.length) * Math.PI * 2 - Math.PI / 2 + Math.PI / MOCK_BROKERS.length;
        return { id: `brk:${b.id}`, label: b.name, x: cx + Math.cos(a) * 320, y: cy + Math.sin(a) * 215, r: 5, type: "broker" };
    });

    const links: Link[] = services.map((s) => ({ from: user.id, to: s.id, kind: "user_service" as const }));

    // 2-3 brokers per service
    services.forEach((svc, i) => {
        const baseSeed = i * 1337 + 42;
        const count = 2 + Math.floor(seededRand(baseSeed) * 2);
        const used = new Set<number>();
        for (let k = 0; k < count; k++) {
            const idx = Math.floor(seededRand(baseSeed + k + 99) * brokers.length);
            if (used.has(idx)) continue;
            used.add(idx);
            links.push({ from: svc.id, to: brokers[idx]!.id, kind: "service_broker" });
        }
    });

    return { nodes: [user, ...services, ...brokers], links };
}

const GRAPH = buildGraph();
const NODE_BY_ID = new Map(GRAPH.nodes.map((n) => [n.id, n]));

function describe(node: Node) {
    if (node.type === "user") return { title: "You", desc: "Your email account" };
    if (node.type === "service") return { title: node.label, desc: node.sublabel || "Service" };
    return { title: node.label, desc: "Data broker" };
}

function NetworkGraphPreview() {
    const [activeId, setActiveId] = React.useState<string | null>(null);
    const active = activeId ? NODE_BY_ID.get(activeId) ?? null : null;
    const connected = React.useMemo(() => {
        if (!activeId) return null;
        const ids = new Set<string>([activeId]);
        for (const l of GRAPH.links) {
            if (l.from === activeId) ids.add(l.to);
            if (l.to === activeId) ids.add(l.from);
        }
        return ids;
    }, [activeId]);

    const info = active ? describe(active) : null;

    return (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            {/* Header */}
            <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-foreground">Digital Shadow Map</h3>
                    <p className="mt-0.5 text-sm text-foreground/55">Your data flow: you, the services you use, and the data brokers behind them</p>
                </div>
                <div className="flex items-center gap-4 text-xs text-foreground/60">
                    <LegendItem className="bg-primary" label="You" />
                    <LegendItem className="border border-primary bg-card" label="Services" />
                    <LegendItem className="bg-red-500/70" label="Brokers" />
                </div>
            </div>

            {/* Graph */}
            <div className="relative bg-background">
                <svg
                    viewBox={`0 0 ${W} ${H}`}
                    className="block h-auto w-full"
                    role="img"
                    aria-label={`Example map: you connect to ${MOCK_SERVICES.length} services, which share data with ${MOCK_BROKERS.length} data brokers`}
                >
                    {/* Links */}
                    <g>
                        {GRAPH.links.map((l) => {
                            const a = NODE_BY_ID.get(l.from)!;
                            const b = NODE_BY_ID.get(l.to)!;
                            const lit = connected ? connected.has(l.from) && connected.has(l.to) && (l.from === activeId || l.to === activeId) : false;
                            const dim = connected && !lit;
                            const isBroker = l.kind === "service_broker";
                            return (
                                <line
                                    key={`${l.from}-${l.to}`}
                                    x1={a.x}
                                    y1={a.y}
                                    x2={b.x}
                                    y2={b.y}
                                    strokeWidth={isBroker ? 1 : 1.5}
                                    strokeDasharray={isBroker ? "4 4" : undefined}
                                    className={`transition-opacity duration-200 ${isBroker ? "stroke-red-500" : "stroke-primary"}`}
                                    opacity={dim ? 0.08 : lit ? 0.9 : isBroker ? 0.3 : 0.45}
                                />
                            );
                        })}
                    </g>

                    {/* Nodes */}
                    {GRAPH.nodes.map((n) => {
                        const dim = connected && !connected.has(n.id);
                        const { title, desc } = describe(n);
                        const labelBelow = n.type !== "broker";
                        return (
                            <g
                                key={n.id}
                                tabIndex={0}
                                role="button"
                                aria-label={`${title}: ${desc}`}
                                onMouseEnter={() => setActiveId(n.id)}
                                onMouseLeave={() => setActiveId(null)}
                                onFocus={() => setActiveId(n.id)}
                                onBlur={() => setActiveId(null)}
                                className="cursor-pointer outline-none [&:focus-visible>circle:first-of-type]:stroke-ring"
                                opacity={dim ? 0.3 : 1}
                                style={{ transition: "opacity 200ms" }}
                            >
                                {/* Larger invisible hit area */}
                                <circle cx={n.x} cy={n.y} r={n.r + 10} className="fill-transparent stroke-transparent" strokeWidth={2} />
                                <circle
                                    cx={n.x}
                                    cy={n.y}
                                    r={n.r}
                                    strokeWidth={n.type === "service" ? 2 : 0}
                                    className={
                                        n.type === "user" ? "fill-primary" : n.type === "service" ? "fill-card stroke-primary" : "fill-red-500/70"
                                    }
                                />
                                {n.type === "user" ? (
                                    <text x={n.x} y={n.y} textAnchor="middle" dominantBaseline="central" className="fill-primary-foreground text-[12px] font-semibold">
                                        You
                                    </text>
                                ) : (
                                    <text
                                        x={labelBelow ? n.x : n.x + (n.x >= W / 2 ? 10 : -10)}
                                        y={labelBelow ? n.y + n.r + 16 : n.y}
                                        textAnchor={labelBelow ? "middle" : n.x >= W / 2 ? "start" : "end"}
                                        dominantBaseline={labelBelow ? "auto" : "central"}
                                        className={`hidden sm:inline ${n.type === "service" ? "fill-foreground text-[13px] font-medium" : "fill-foreground/55 text-[11px]"}`}
                                    >
                                        {n.label}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </svg>
            </div>

            {/* Footer: counts, and details of the node in focus */}
            <div className="flex min-h-[3.25rem] flex-col gap-1 border-t border-border px-5 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6" aria-live="polite">
                <p className="tabular-nums text-foreground/55">
                    <span className="font-medium text-foreground">{MOCK_SERVICES.length}</span> services
                    <span aria-hidden> · </span>
                    <span className="font-medium text-foreground">{MOCK_BROKERS.length}</span> brokers
                </p>
                <p className="text-foreground/55">
                    {info ? (
                        <>
                            <span className="font-medium text-foreground">{info.title}</span> · {info.desc}
                        </>
                    ) : (
                        "Hover or focus a node to see details"
                    )}
                </p>
            </div>
        </div>
    );
}

function LegendItem({ className, label }: { className: string; label: string }) {
    return (
        <span className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-full ${className}`} aria-hidden />
            <span>{label}</span>
        </span>
    );
}

export function DigitalShadowSection() {
    return (
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 space-y-3">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-foreground/50">Example</p>
                <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Your Digital Shadow</h2>
                <p className="max-w-2xl text-base leading-relaxed text-foreground/60">
                    See how your online accounts connect to data brokers. Each line represents a potential data flow.
                </p>
            </div>

            <NetworkGraphPreview />
        </section>
    );
}
