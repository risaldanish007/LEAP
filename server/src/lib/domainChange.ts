import { DOMAIN_CHANGE_COOLDOWN_DAYS } from "@leap/shared";

const cooldownMs = DOMAIN_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export interface DomainChangeCheck {
  allowed: boolean;
  nextAllowedAt: string | null;
}

export function checkDomainChange(
  domainChangedAt: string | null,
  now: Date,
): DomainChangeCheck {
  if (domainChangedAt === null) {
    return { allowed: true, nextAllowedAt: null };
  }

  const nextAllowed = new Date(
    new Date(domainChangedAt).getTime() + cooldownMs,
  );
  return {
    allowed: now.getTime() >= nextAllowed.getTime(),
    nextAllowedAt: nextAllowed.toISOString(),
  };
}
