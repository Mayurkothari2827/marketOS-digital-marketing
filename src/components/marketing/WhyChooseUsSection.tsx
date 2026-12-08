import React from 'react';
import {
  CalendarCheck2,
  Sparkles,
  Clock,
  ShieldCheck,
  IndianRupee,
  Repeat,
  Wand2,
  ArrowRight,
} from 'lucide-react';

interface BenefitItem {
  num: string;
  title: string;
  subtitle: string;
  description: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
}

const BENEFITS: BenefitItem[] = [
  {
    num: '01',
    title: 'Fully Automated Festival Marketing',
    subtitle: 'Diwali, Holi, Eid, Pongal & 20+ occasions',
    description:
      'MarketOS tracks upcoming Indian festivals and regional shopping peaks automatically, preparing tailored campaigns days in advance.',
    accent: '#2947b3',
    icon: CalendarCheck2,
  },
  {
    num: '02',
    title: 'Zero Manual Campaign Creation',
    subtitle: 'Subscribe once. Stay visible all year.',
    description:
      'Never open Canva or stare at a blank caption box again. Copy, hashtags, and branded creatives are crafted for your shop automatically.',
    accent: '#db583b',
    icon: Wand2,
  },
  {
    num: '03',
    title: 'Smart Generation & Scheduling',
    subtitle: 'Auto-published via Meta Graph API',
    description:
      'Campaigns are scheduled ahead of each festival window and published to Instagram & Facebook in the background—even when you are offline.',
    accent: '#edb83e',
    icon: Sparkles,
  },
  {
    num: '04',
    title: 'Affordable SMB Subscription',
    subtitle: 'Starting at ₹499/month',
    description:
      'Built for Indian retail shops, coaching institutes, cafes, salons, and local services—at a fraction of a traditional agency retainer.',
    accent: '#344938',
    icon: IndianRupee,
  },
  {
    num: '05',
    title: 'Private, Isolated Customer Data',
    subtitle: 'Row-level security & full ownership',
    description:
      'Your business profile, brand assets, offers, and campaign archive live in isolated database storage—never shared with other businesses.',
    accent: '#2947b3',
    icon: ShieldCheck,
  },
  {
    num: '06',
    title: 'Hours Saved Every Single Week',
    subtitle: 'Focus on customers, not content calendars',
    description:
      'Reclaim 10+ hours every festival season while keeping WhatsApp broadcasts, Instagram feeds, and Facebook pages active and on-brand.',
    accent: '#db583b',
    icon: Clock,
  },
];

export const WhyChooseUsSection: React.FC<{ onExplorePricing?: () => void }> = ({
  onExplorePricing,
}) => {
  return (
    <section className="why-choose-section" id="why-choose-us">
      <div className="why-choose-header">
        <div>
          <div className="studio-eyebrow">
            <span /> 02 / WHY CHOOSE MARKETOS
          </div>
          <h2 className="why-choose-title">
            Consistent presence,<br />
            <em>zero</em> festival scramble.
          </h2>
        </div>

        <div className="why-choose-lead">
          <p>
            Most local businesses miss peak festive sales simply because running a store leaves no
            time to design posts or remember every occasion. MarketOS acts as your always-on
            festival marketing department.
          </p>
          <div className="why-consistency-pill">
            <Repeat className="w-4 h-4 text-[#2947b3] shrink-0" />
            <span>
              <strong>365-Day Continuity:</strong> Consistent online presence across every major
              Indian festival, regional celebration & shopping peak.
            </span>
          </div>
        </div>
      </div>

      <div className="why-grid">
        {BENEFITS.map((item) => {
          const Icon = item.icon;
          return (
            <article key={item.num} className="why-card group">
              <div className="why-card-top">
                <span className="why-num">{item.num}</span>
                <div
                  className="why-icon-badge"
                  style={{ backgroundColor: item.accent }}
                >
                  <Icon className="w-4 h-4 text-[#fffdf6]" />
                </div>
              </div>
              <h3>{item.title}</h3>
              <div className="why-subtitle">{item.subtitle}</div>
              <p>{item.description}</p>
            </article>
          );
        })}
      </div>

      {onExplorePricing && (
        <div className="why-cta-bar">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[1.6px] text-[#626455] block">
              READY FOR HANDS-FREE FESTIVAL GROWTH?
            </span>
            <strong className="font-serif text-xl sm:text-2xl font-normal text-[#25291f]">
              Set up your business brief once—let MarketOS handle every festival automatically.
            </strong>
          </div>
          <button
            type="button"
            onClick={onExplorePricing}
            className="hero-cta shrink-0"
          >
            <span>View Subscription Plans</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
};
