import type { TuiPanesTask } from '../../types'

type Status = TuiPanesTask['status']

const TEXT_LIMIT = 300

function isStatus(value: unknown): value is Status {
  return value === 'pending' || value === 'in_progress' || value === 'completed'
}

/** the times a task carries after it moves to `status`. */
function moved(task: TuiPanesTask, status: Status, now: number): TuiPanesTask {
  if (status === task.status) return task
  const { startedAt, finishedAt, ...rest } = task
  if (status === 'pending') return { ...rest, status }
  if (status === 'completed') return { ...rest, status, startedAt, finishedAt: now }
  // a task taken up again starts its time over.
  const kept = task.status === 'completed' ? now : (startedAt ?? now)
  return { ...rest, status, startedAt: kept }
}

function kept(text: string): string {
  return text.slice(0, TEXT_LIMIT)
}

export function created(
  tasks: readonly TuiPanesTask[],
  id: string,
  subject: string,
  activeForm: string | undefined,
): TuiPanesTask[] {
  const task: TuiPanesTask = { id, subject: kept(subject), status: 'pending' }
  if (activeForm !== undefined) task.activeForm = kept(activeForm)
  return [...tasks.filter(other => other.id !== id), task]
}

export type TaskChange = {
  taskId: string
  subject?: string
  activeForm?: string
  status?: string
}

export function updated(
  tasks: readonly TuiPanesTask[],
  change: TaskChange,
  now: number,
): TuiPanesTask[] {
  if (change.status === 'deleted') return tasks.filter(task => task.id !== change.taskId)
  return tasks.map(task => {
    if (task.id !== change.taskId) return task
    const next = { ...task }
    if (change.subject !== undefined) next.subject = kept(change.subject)
    if (change.activeForm !== undefined) next.activeForm = kept(change.activeForm)
    return isStatus(change.status) ? moved(next, change.status, now) : next
  })
}

export type Todo = { content: string; status: string; activeForm?: string }

/** the whole list, keeping the times of the entries it held before. */
export function replaced(
  tasks: readonly TuiPanesTask[],
  todos: readonly Todo[],
  now: number,
): TuiPanesTask[] {
  const left = [...tasks]
  return todos.map((todo, index) => {
    const found = left.findIndex(task => task.subject === kept(todo.content))
    const before: TuiPanesTask =
      found < 0
        ? { id: `todo:${index}:${todo.content.slice(0, 40)}`, subject: kept(todo.content), status: 'pending' }
        : left.splice(found, 1)[0]!
    const next = todo.activeForm === undefined ? before : { ...before, activeForm: kept(todo.activeForm) }
    return isStatus(todo.status) ? moved(next, todo.status, now) : next
  })
}
