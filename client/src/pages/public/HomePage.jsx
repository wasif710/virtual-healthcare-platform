import {
  ArrowRight,
  CalendarDays,
  FileText,
  House,
  Stethoscope,
  Video,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';
import healthcareHero from '../../assets/healthcare-hero.png';

const services = [
  {
    title: 'Telemedicine',
    description:
      'Connect with your doctor online and keep consultation details together.',
    icon: Video,
    to: '/doctors',
    action: 'Find a doctor',
  },
  {
    title: 'Home Visits',
    description:
      'Explore care at home based on provider availability and service coverage.',
    icon: House,
    to: '/home-visits',
    action: 'Request a home visit',
  },
  {
    title: 'Patient Records',
    description:
      'Keep your consultations, prescriptions and uploaded reports organized.',
    icon: FileText,
    to: '/my-health',
    action: 'Open My Health',
  },
  {
    title: 'AI-Based Symptom Checker',
    description:
      'Share your symptoms through guided questions to help choose suitable care.',
    icon: Stethoscope,
    to: '/symptom-checker',
    action: 'Check symptoms',
  },
];

const careSteps = [
  {
    number: '01',
    title: 'Choose your care',
    description:
      'Find a doctor directly or use guided symptom intake to explore a relevant specialty.',
  },
  {
    number: '02',
    title: 'Select an appointment',
    description:
      'Review the doctor, consultation mode and available time before booking.',
  },
  {
    number: '03',
    title: 'Keep your care connected',
    description:
      'Access consultation records and continue with a follow-up when needed.',
  },
];

const frequentlyAskedQuestions = [
  {
    question: 'Do I need a diagnosed illness to use the platform?',
    answer:
      'No. You can seek care for symptoms, a routine checkup or a follow-up. Your account stays available even when a care case is closed.',
  },
  {
    question: 'Can I choose my own doctor?',
    answer:
      'Yes. Doctor selection stays with you. Guided symptom intake can help suggest a specialty, but it does not replace your choice.',
  },
  {
    question: 'Does the symptom checker provide a medical diagnosis?',
    answer:
      'No. It collects information and supports care navigation. A qualified healthcare professional must assess your condition.',
  },
  {
    question: 'Can a doctor use the platform for their own healthcare?',
    answer:
      'Yes. Doctors have a personal My Health area and receive care from another doctor. They cannot act as their own treating doctor on the platform.',
  },
  {
    question: 'Should I wait for an online appointment in an emergency?',
    answer:
      'No. Contact your local emergency service or seek immediate in-person emergency care. This platform does not guarantee an emergency response or ambulance dispatch.',
  },
];

function HomePage() {
  const reduceMotion = useReducedMotion();

  // Keep content visible without movement when reduced motion is preferred.
  const entrance = {
    initial: reduceMotion ? false : { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.45, ease: 'easeOut' },
  };

  return (
    <main id="main-content" className="home-page" tabIndex={-1}>
      <section className="home-hero" aria-labelledby="home-title">
        <div className="vh-container home-hero__grid">
          <motion.div className="home-hero__content" {...entrance}>
            <h1 id="home-title" className="home-hero__title">
              Find care that <span>fits your day.</span>
            </h1>

            <p className="home-hero__description">
              A clearer path from finding a doctor to managing your
              appointments, consultations and health records.
            </p>

            <div className="home-hero__actions">
              <Link
                to="/doctors"
                className="vh-button vh-button--primary"
              >
                Find a doctor
                <ArrowRight size={18} aria-hidden="true" />
              </Link>

              <Link
                to="/symptom-checker"
                className="vh-button vh-button--secondary"
              >
                Check symptoms
              </Link>
            </div>

            <ul className="home-hero__highlights">
              <li>
                <CalendarDays size={18} aria-hidden="true" />
                Appointments
              </li>
              <li>
                <Video size={18} aria-hidden="true" />
                Online consultations
              </li>
              <li>
                <FileText size={18} aria-hidden="true" />
                Health records
              </li>
            </ul>
          </motion.div>

          <motion.div
            className="home-hero__visual"
            {...entrance}
            transition={{
              duration: 0.5,
              delay: reduceMotion ? 0 : 0.1,
              ease: 'easeOut',
            }}
          >
            <img
              src={healthcareHero}
              className="home-hero__image"
              alt="Illustration of a doctor using a digital healthcare platform."
              width={1448}
              height={1086}
              fetchPriority="high"
              decoding="async"
            />

          </motion.div>
        </div>
      </section>

      <section
        id="care-services"
        className="vh-section home-services"
        aria-labelledby="services-title"
      >
        <div className="vh-container">
          <div className="home-section-heading">
            <div>
              <p className="vh-eyebrow">YOUR CARE OPTIONS</p>
              <h2 id="services-title">Care that fits your needs</h2>
            </div>

            <p>
              Understand your options and take the next step with confidence.
            </p>
          </div>

          <div className="home-services__grid">
            {services.map(({ title, description, icon: Icon, to, action }) => (
              <Link className="home-service" key={title} to={to}>
                <div className="home-service__icon">
                  <Icon size={26} strokeWidth={1.8} aria-hidden="true" />
                </div>

                <h3>{title}</h3>
                <p>{description}</p>
                <span className="home-service__action">{action}<ArrowRight size={17} aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section
        id="how-it-works"
        className="vh-section home-process"
        aria-labelledby="process-title"
      >
        <div className="vh-container">
          <div className="home-section-heading home-section-heading--center">
            <p className="vh-eyebrow">A SIMPLE PATH TO CARE</p>
            <h2 id="process-title">From your first question to your follow-up</h2>
            <p>
              Each step keeps the next one clear, with your care history
              connected along the way.
            </p>
          </div>

          <ol className="home-process__steps">
            {careSteps.map((step) => (
              <li className="home-process__step" key={step.number}>
                <span className="home-process__number" aria-hidden="true">
                  {step.number}
                </span>

                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section
        id="common-questions"
        className="vh-section home-faq"
        aria-labelledby="faq-title"
      >
        <div className="vh-container home-faq__grid">
          <div className="home-faq__intro">
            <p className="vh-eyebrow">BEFORE YOU BEGIN</p>
            <h2 id="faq-title">A little clarity goes a long way</h2>
            <p className="vh-muted">
              Answers to common questions about choosing care and using
              the platform.
            </p>
          </div>

          <div className="home-faq__list">
            {frequentlyAskedQuestions.map(({ question, answer }) => (
              <details className="home-faq__item" key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

export default HomePage;
