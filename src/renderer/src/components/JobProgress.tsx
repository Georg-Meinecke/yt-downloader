import type { ReactNode } from 'react'
import type { Job, JobStep, JobStepStatus } from '../../../shared/types'
import { useI18n } from '../i18n'
import { formatBytes } from '../utils'
import { IconCheck } from './Icons'

/**
 * Fortschritts-Grafik eines Downloads.
 *
 * Ring (Gesamtfortschritt) + Kennzahlen (Bytes, Speed, Restzeit, Fragmente) +
 * Schritt-Checkliste, die zeigt, was schon fertig ist und was genau noch fehlt.
 */

const RING_SIZE = 64
const RING_RADIUS = 26
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function ProgressRing ({ percent, status }: { percent: number; status: Job['status'] }): ReactNode {
  const clamped = Math.max(0, Math.min(100, percent))
  const offset = RING_CIRCUMFERENCE * (1 - clamped / 100)

  return (
    <svg
      className={`ring ring--${status}`}
      width={RING_SIZE}
      height={RING_SIZE}
      viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
      aria-hidden="true"
    >
      <circle
        className="ring-track"
        cx={RING_SIZE / 2}
        cy={RING_SIZE / 2}
        r={RING_RADIUS}
      />
      <circle
        className="ring-fill"
        cx={RING_SIZE / 2}
        cy={RING_SIZE / 2}
        r={RING_RADIUS}
        strokeDasharray={RING_CIRCUMFERENCE}
        strokeDashoffset={offset}
      />
      <text className="ring-value" x="50%" y="51%" textAnchor="middle" dominantBaseline="middle">
        {Math.round(clamped)}%
      </text>
    </svg>
  )
}

function StepMark ({ status }: { status: JobStepStatus }): ReactNode {
  if (status === 'done') return <span className="step-mark step-mark--done"><IconCheck size={11} /></span>
  if (status === 'active') return <span className="step-mark step-mark--active" />
  if (status === 'skipped') return <span className="step-mark step-mark--skipped">–</span>
  return <span className="step-mark step-mark--pending" />
}

interface JobProgressProps {
  job: Job
}

export function JobProgress ({ job }: JobProgressProps): ReactNode {
  const { t, lang } = useI18n()
  const steps = job.steps ?? []
  const activeIndex = steps.findIndex((step) => step.status === 'active')
  const active: JobStep | undefined = activeIndex >= 0 ? steps[activeIndex] : undefined
  const left = steps.filter(
    (step) => step.status === 'pending' || step.status === 'active'
  ).length

  const stage =
    job.status === 'queued'
      ? t('queue.statusQueued')
      : job.status === 'paused'
        ? t('queue.statusPaused')
        : active
          ? t('queue.step', {
              index: activeIndex + 1,
              count: steps.length,
              label: t(`queue.step.${active.id}`)
            })
          : ''

  const meta: string[] = []
  if (job.bytesTotal && job.bytesTotal > 0) {
    meta.push(
      t('queue.bytesOf', {
        done: formatBytes(job.bytesDone ?? 0, lang),
        total: formatBytes(job.bytesTotal, lang)
      })
    )
  } else if (job.bytesDone && job.bytesDone > 0) {
    meta.push(formatBytes(job.bytesDone, lang))
  }
  if (job.speed) meta.push(job.speed)
  if (job.eta) meta.push(t('queue.eta', { time: job.eta }))
  if (job.fragmentCount) {
    meta.push(
      t('queue.fragments', {
        index: job.fragmentIndex ?? 0,
        count: job.fragmentCount
      })
    )
  }
  // Vor den ersten Fortschrittszeilen (Metadaten-Abruf) einen Hinweis zeigen.
  if (meta.length === 0 && job.status === 'downloading') {
    meta.push(t('queue.statusStarting'))
  }

  return (
    <div className="job-progress">
      <ProgressRing percent={job.progress} status={job.status} />

      <div className="job-progress-body">
        <div className="job-progress-head">
          {stage && <span className="job-progress-stage">{stage}</span>}
          {active && left > 0 && (
            <span className="job-progress-left">{t('queue.stepsLeft', { count: left })}</span>
          )}
        </div>

        {meta.length > 0 && (
          <div className="job-progress-meta">{meta.join(' · ')}</div>
        )}

        {steps.length > 0 && (
          <ul className="job-steps">
            {steps.map((step) => (
              <li key={step.id} className={`job-step job-step--${step.status}`}>
                <StepMark status={step.status} />
                <span>{t(`queue.step.${step.id}`)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
