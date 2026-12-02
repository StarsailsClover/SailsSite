export type SiteChannel = "personal" | "tech";

export function detectChannel(hostname: string): SiteChannel {
  const host = hostname.toLowerCase();
  if (host === "tech.localhost" || host.startsWith("tech.")) return "tech";
  if (host.endsWith("primaai.top")) return "personal";
  if (host.endsWith("oxygenai.top")) return "tech";
  return "personal";
}

export function isAdminHostname(hostname: string) {
  const host = hostname.toLowerCase();
  return host === "sails-gg.oxygenai.top" || host === "sails-gg.primaai.top";
}

export const channelMeta = {
  personal: {
    title: "飞流星墅",
    subtitle: "StarsailsClover",
    adminLabel: "飞流星墅写作室",
    publicOrigin: "https://sails.primaai.top",
  },
  tech: {
    title: "Sails's Tech. Blog",
    subtitle: "Engineering notes",
    adminLabel: "Sails's Tech. 编辑器",
    publicOrigin: "https://sails.oxygenai.top",
  },
} as const;
