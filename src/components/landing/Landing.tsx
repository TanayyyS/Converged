import { Faq } from './Faq';
import { Hero } from './Hero';
import { HowItWorks } from './HowItWorks';
import { Privacy } from './Privacy';

export function Landing() {
  return (
    <main id="top" className="landing">
      <Hero />
      <HowItWorks />
      <Privacy />
      <Faq />
    </main>
  );
}
