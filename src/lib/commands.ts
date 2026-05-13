import { DEFAULT_PROFILE, type ProfileFields } from "./storage";

export type SlashCommand = {
  id: string;
  slash: string;
  title: string;
  description: string;
  kind: "static" | "ai";
  field?: keyof ProfileFields;
  value: string;
};

const STATIC_COMMANDS: Array<Omit<SlashCommand, "value" | "kind"> & { field: keyof ProfileFields }> = [
  {
    id: "first",
    slash: "/first",
    title: "First name",
    description: "Insert your saved first name.",
    field: "firstName",
  },
  {
    id: "firstname",
    slash: "/firstname",
    title: "First name",
    description: "Insert your saved first name.",
    field: "firstName",
  },
  {
    id: "last",
    slash: "/last",
    title: "Last name",
    description: "Insert your saved last name.",
    field: "lastName",
  },
  {
    id: "lastname",
    slash: "/lastname",
    title: "Last name",
    description: "Insert your saved last name.",
    field: "lastName",
  },
  {
    id: "name",
    slash: "/name",
    title: "Full name",
    description: "Insert your saved full name.",
    field: "fullName",
  },
  {
    id: "email",
    slash: "/email",
    title: "Email",
    description: "Insert your saved email address.",
    field: "email",
  },
  {
    id: "phone",
    slash: "/phone",
    title: "Phone",
    description: "Insert your saved phone number.",
    field: "phone",
  },
  {
    id: "location",
    slash: "/location",
    title: "Location",
    description: "Insert your saved location.",
    field: "location",
  },
  {
    id: "linkedin",
    slash: "/linkedin",
    title: "LinkedIn",
    description: "Insert your LinkedIn profile.",
    field: "linkedin",
  },
  {
    id: "portfolio",
    slash: "/portfolio",
    title: "Portfolio",
    description: "Insert your portfolio URL.",
    field: "portfolio",
  },
  {
    id: "resume",
    slash: "/resume",
    title: "Resume",
    description: "Insert your resume URL.",
    field: "resumeUrl",
  },
  {
    id: "notice",
    slash: "/notice",
    title: "Notice period",
    description: "Insert your notice period.",
    field: "noticePeriod",
  },
  {
    id: "exp",
    slash: "/exp",
    title: "Experience",
    description: "Insert your experience.",
    field: "experience",
  },
  {
    id: "github",
    slash: "/github",
    title: "GitHub",
    description: "Insert your GitHub profile.",
    field: "github",
  },
  {
    id: "summary",
    slash: "/summary",
    title: "Professional summary",
    description: "Insert your saved professional summary.",
    field: "summary",
  },
  {
    id: "intro",
    slash: "/intro",
    title: "Cover intro",
    description: "Insert your saved intro paragraph.",
    field: "intro",
  },
  {
    id: "workauth",
    slash: "/workauth",
    title: "Work authorization",
    description: "Insert your work authorization note.",
    field: "workAuthorization",
  },
  {
    id: "availability",
    slash: "/availability",
    title: "Availability",
    description: "Insert your availability.",
    field: "availability",
  },
];

export function buildCommands(profile: Partial<ProfileFields> = DEFAULT_PROFILE): SlashCommand[] {
  const mergedProfile = { ...DEFAULT_PROFILE, ...profile };
  const savedCommands = STATIC_COMMANDS.map((command) => ({
    ...command,
    kind: "static" as const,
    value: mergedProfile[command.field] ?? "",
  }));

  return [
    ...savedCommands,
    {
      id: "ask",
      slash: "/ask",
      title: "Ask AI",
      description: "Generate a tailored answer from your saved profile.",
      kind: "ai",
      value: "",
    },
  ];
}

export function findCommand(input: string, profile?: Partial<ProfileFields>) {
  const normalized = input.trim().toLowerCase();
  return buildCommands(profile).find((command) => command.slash === normalized || command.id === normalized.replace("/", ""));
}
