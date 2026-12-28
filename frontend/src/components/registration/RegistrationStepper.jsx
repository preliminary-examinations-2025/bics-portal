import React from 'react';
import { Check } from 'lucide-react';

const STEPS = [
  { id: 1, label: 'Personal & IDs' },
  { id: 2, label: 'Addresses & OTP' },
  { id: 3, label: 'Academics & Support' },
  { id: 4, label: 'Courses & History' },
  { id: 5, label: 'Documents & Letter' },
  { id: 6, label: 'Review & Terms' }
];

export default function RegistrationStepper({ currentStep, maxReachedStep, onStepSelect }) {
  const pct = Math.round(((currentStep - 1) / (STEPS.length - 1)) * 100);

  return (
    <div>
      <div className="reg-stepper-bar" role="tablist" aria-label="Course registration progress">
        {STEPS.map((step, idx) => {
          const isActive = currentStep === step.id;
          const isDone = currentStep > step.id;
          const canJump = step.id <= maxReachedStep && step.id !== currentStep;

          return (
            <React.Fragment key={step.id}>
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                disabled={!canJump && !isActive}
                onClick={() => canJump && onStepSelect(step.id)}
                className={`reg-step-pill ${isActive ? 'is-active' : isDone ? 'is-done' : ''}`}
                style={{ cursor: canJump ? 'pointer' : isActive ? 'default' : 'not-allowed' }}
              >
                <span className="reg-step-index">
                  {isDone ? <Check size={12} strokeWidth={2.5} /> : step.id}
                </span>
                <span className="reg-step-label">{step.label}</span>
              </button>
              {idx < STEPS.length - 1 && (
                <div className={`reg-step-connector ${currentStep > step.id ? 'is-done' : ''}`} />
              )}
            </React.Fragment>
          );
        })}
      </div>
      <div className="reg-progress-track" aria-hidden="true">
        <div className="reg-progress-fill" style={{ width: `${Math.max(8, pct)}%` }} />
      </div>
    </div>
  );
}
