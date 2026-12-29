/** Under every public breach check: where the answer comes from, and that nothing typed is kept (api/breach_check). */
export function BreachCheckNote({ className = "" }: { className?: string }) {
    return (
        <p className={`text-xs leading-relaxed text-foreground/60 ${className}`}>
            We check Have I Been Pwned live. We don&apos;t keep leaked data, and we don&apos;t save what you enter here.
        </p>
    );
}
