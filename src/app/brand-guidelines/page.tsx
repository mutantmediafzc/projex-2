import type { Metadata } from "next";
import Image from "next/image";
import BrandIcon from "@/components/BrandIcon";
import {
  BRAND_COLOURS,
  BRAND_LOGOS,
  CORE_COLOURS,
  INTERFACE_COLOURS,
  LEAD_SOURCE_TAGS,
  PIPELINE_STAGES,
  READABILITY,
  RECORD_ICONS,
  SUPPORT_COLOURS,
} from "@/lib/brandTheme";

export const metadata: Metadata = {
  title: "Brand guidelines | Projex by Mutant",
  description: "Mutant Media CRM colours, fonts, icons and logo versions.",
};

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-label mb-3 text-[11px] uppercase text-brand-olive">
      {children}
    </h2>
  );
}

const LIGHT_SWATCHES = new Set<string>([
  BRAND_COLOURS.cream,
  BRAND_COLOURS.white,
  BRAND_COLOURS.hairline,
  BRAND_COLOURS.textOnDark,
]);

export default function BrandGuidelinesPage() {
  const stages = Object.values(PIPELINE_STAGES);

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-16 text-brand-body">
      {/* Hero */}
      <header className="rounded-3xl bg-brand-brown px-6 py-10 sm:px-10">
        <div className="flex items-start justify-between gap-4">
          <Image
            src={BRAND_LOGOS.cream}
            alt="Mutant"
            width={1998}
            height={398}
            priority
            className="h-8 w-auto"
          />
          <span className="font-label text-[11px] uppercase text-brand-gold">
            CRM theme
          </span>
        </div>
        <h1 className="font-display mt-8 text-5xl leading-[1.05] text-brand-cream sm:text-6xl">
          Colours and icons for our CRM
        </h1>
        <p className="mt-5 max-w-2xl text-brand-text-on-dark">
          Taken from the live mutant.ae website and our house document style.
          Use these exact codes for email templates, forms, the chat widget,
          pipeline labels and tags.
        </p>
      </header>

      {/* Core colours */}
      <section>
        <SectionLabel>Core colours</SectionLabel>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CORE_COLOURS.map((colour) => (
            <div
              key={colour.hex}
              className="overflow-hidden rounded-2xl border border-brand-hairline bg-white"
            >
              <div className="h-24" style={{ backgroundColor: colour.hex }} />
              <div className="space-y-1 p-4">
                <p className="font-medium text-brand-brown">{colour.name}</p>
                <p className="font-label text-xs text-brand-body">
                  {colour.hex} · {colour.rgb}
                </p>
                <p className="text-sm">{colour.usage}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Support colours */}
      <section>
        <SectionLabel>Text and support colours</SectionLabel>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SUPPORT_COLOURS.map((colour) => (
            <div key={colour.hex} className="flex items-center gap-3">
              <span
                className={`h-11 w-11 shrink-0 rounded-xl ${
                  LIGHT_SWATCHES.has(colour.hex) ? "border border-brand-hairline" : ""
                }`}
                style={{ backgroundColor: colour.hex }}
              />
              <div>
                <p className="text-sm font-medium text-brand-brown">{colour.name}</p>
                <p className="font-label text-xs">{colour.hex}</p>
                <p className="text-xs text-brand-muted">{colour.usage}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Fonts and 60/30/10 */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl bg-brand-sand p-6">
          <p className="font-label text-[11px] uppercase text-brand-brown">Fonts</p>
          <p className="font-display mt-2 text-3xl text-brand-brown">
            Instrument Serif, headlines
          </p>
          <p className="mt-2 text-sm">
            Inter for body text. <span className="font-label">DM Mono</span> for
            labels and buttons. If a tool has no Google Fonts, use Georgia for
            headlines and Arial for the rest.
          </p>
        </div>
        <div className="rounded-2xl bg-brand-brown p-6">
          <p className="font-label text-[11px] uppercase text-brand-gold">
            The 60 / 30 / 10 rule
          </p>
          <p className="mt-3 text-brand-cream">
            60% cream and sand backgrounds. 30% brown for text and dark panels.
            10% olive and gold for buttons, stage labels and highlights.
            Terracotta and blue stay rare.
          </p>
        </div>
      </section>

      {/* Colours in the CRM */}
      <section>
        <h2 className="font-display text-4xl text-brand-brown">Colours in the CRM</h2>
        <p className="mt-2 mb-6">
          Which code goes where. Set these once in brand settings so every new
          email, form and page starts on brand.
        </p>
        <SectionLabel>Interface and emails</SectionLabel>
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Email preview */}
          <div className="flex flex-col overflow-hidden rounded-2xl border border-brand-hairline bg-brand-cream">
            <div className="bg-brand-brown px-5 py-4">
              <Image
                src={BRAND_LOGOS.cream}
                alt="Mutant"
                width={1998}
                height={398}
                className="h-6 w-auto"
              />
            </div>
            <div className="flex-1 space-y-4 p-5">
              <p className="font-display text-3xl text-brand-brown">Your audit is ready</p>
              <p>
                Body copy sits in #4A3A30 on cream. Links use{" "}
                <a href="#interface" className="text-brand-olive underline">
                  olive, underlined
                </a>
                .
              </p>
              <div className="flex flex-wrap gap-2">
                <span className="font-label inline-flex rounded-full bg-brand-olive px-5 py-2 text-sm text-brand-cream">
                  Book a call
                </span>
                <span className="font-label inline-flex rounded-full border border-brand-brown px-5 py-2 text-sm text-brand-brown">
                  View audit
                </span>
              </div>
              <p className="rounded-xl bg-brand-olive-tint px-4 py-3 text-sm text-brand-brown">
                Callout box in Olive Tint with brown text.
              </p>
            </div>
            <div className="font-label bg-brand-sand px-5 py-3 text-xs text-brand-brown">
              Footer band in Sand
            </div>
          </div>

          {/* Element table */}
          <div id="interface" className="overflow-hidden rounded-2xl border border-brand-hairline bg-white">
            <table className="w-full text-sm">
              <thead className="bg-brand-sand text-left text-brand-brown">
                <tr>
                  <th className="px-4 py-3 font-medium">Element</th>
                  <th className="px-4 py-3 font-medium">Code</th>
                </tr>
              </thead>
              <tbody>
                {INTERFACE_COLOURS.map((row) => (
                  <tr key={row.element} className="border-t border-brand-hairline">
                    <td className="px-4 py-2.5">{row.element}</td>
                    <td className="font-label px-4 py-2.5 text-xs text-brand-brown">
                      {row.code}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Pipeline stages */}
      <section>
        <SectionLabel>Mutant Leads pipeline stages</SectionLabel>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stages.map((stage) => (
            <div
              key={stage.key}
              className="flex items-center gap-4 rounded-2xl border border-brand-hairline bg-white p-4"
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: stage.background, color: stage.text }}
              >
                <BrandIcon name={stage.icon} size={22} />
              </span>
              <div className="space-y-1.5">
                <span
                  className="font-label inline-flex rounded-full px-3 py-1 text-xs"
                  style={{ backgroundColor: stage.background, color: stage.text }}
                >
                  {stage.label}
                </span>
                <p className="font-label text-[11px]">
                  {stage.background} · text {stage.text}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Readability */}
      <section>
        <SectionLabel>Readability rules</SectionLabel>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl bg-brand-olive-tint p-5">
            <p className="font-medium text-brand-brown">Use</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {READABILITY.use.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl bg-brand-sand p-5">
            <p className="font-medium text-brand-brown">Avoid</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {READABILITY.avoid.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Icons */}
      <section>
        <h2 className="font-display text-4xl text-brand-brown">Icons</h2>
        <p className="mt-2 mb-6">
          One line-icon style for records, activities, stages and lead sources.
          Olive line on cream tiles, or cream line on brown. Use the{" "}
          <code className="font-label text-xs">BrandIcon</code> component, or the
          SVG files in <code className="font-label text-xs">/brand/icons</code>.
        </p>

        <SectionLabel>Records and activities</SectionLabel>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {RECORD_ICONS.map((item) => (
            <a
              key={item.icon}
              href={`/brand/icons/${item.icon}.svg`}
              download
              className="flex items-center gap-3 rounded-2xl border border-brand-hairline bg-white p-3 text-brand-brown"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-olive-tint text-brand-olive">
                <BrandIcon name={item.icon} />
              </span>
              <span className="text-sm">{item.label}</span>
            </a>
          ))}
        </div>

        <div className="mt-6">
          <SectionLabel>Lead source tags</SectionLabel>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LEAD_SOURCE_TAGS.map((tag) => (
              <a
                key={tag.code}
                href={`/brand/icons/${tag.icon}.svg`}
                download
                className="font-label flex items-center gap-2 rounded-full border border-brand-brown px-4 py-2 text-sm text-brand-brown"
              >
                <BrandIcon name={tag.icon} size={18} />
                {tag.code} · {tag.label}
              </a>
            ))}
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl bg-brand-sand p-6">
            <p className="font-label text-[11px] uppercase text-brand-brown">Icon rules</p>
            <p className="mt-3 text-sm">
              24 px grid, 1.75 px line, round ends. Line icons only, never filled
              or emoji. Olive #66683F on cream, cream #F4EEE3 on brown. Stage
              icons always sit in their stage colour.
            </p>
          </div>
          <div className="rounded-2xl bg-brand-brown p-6">
            <p className="font-label text-[11px] uppercase text-brand-gold">Logo versions</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a href={BRAND_LOGOS.brown} download className="rounded-lg bg-brand-cream px-3 py-2">
                <Image src={BRAND_LOGOS.brown} alt="Mutant logo, brown" width={1998} height={398} className="h-6 w-auto" />
              </a>
              <a href={BRAND_LOGOS.cream} download className="px-3 py-2">
                <Image src={BRAND_LOGOS.cream} alt="Mutant logo, cream" width={1998} height={398} className="h-6 w-auto" />
              </a>
              <a href={BRAND_LOGOS.olive} download className="rounded-lg bg-brand-cream px-3 py-2">
                <Image src={BRAND_LOGOS.olive} alt="Mutant logo, olive" width={1998} height={398} className="h-6 w-auto" />
              </a>
            </div>
            <p className="mt-4 text-sm text-brand-text-on-dark">
              Brown on light, cream on dark, olive for quiet footers.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
