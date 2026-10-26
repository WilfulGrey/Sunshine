import { describe, it, expect } from 'vitest';
import { 
  getTypeIcon, 
  getTypeColor, 
  getPriorityColor, 
  filterActiveTasks, 
  sortTasksByPriority, 
  getProcessedTasks,
  isTaskDueToday,
  getCallbackLabel
} from './taskUtils';
import { Task } from '../types/Task';
import { User, Bot, Zap } from 'lucide-react';

describe('taskUtils', () => {
  describe('getTypeIcon', () => {
    it('should return User icon for manual type', () => {
      expect(getTypeIcon('manual')).toBe(User);
    });

    it('should return Bot icon for voicebot type', () => {
      expect(getTypeIcon('voicebot')).toBe(Bot);
    });

    it('should return Zap icon for automatic type', () => {
      expect(getTypeIcon('automatic')).toBe(Zap);
    });

    it('should return User icon for unknown type', () => {
      expect(getTypeIcon('unknown')).toBe(User);
    });
  });

  describe('getTypeColor', () => {
    it('should return blue colors for manual type', () => {
      expect(getTypeColor('manual')).toBe('bg-blue-100 text-blue-700');
    });

    it('should return purple colors for voicebot type', () => {
      expect(getTypeColor('voicebot')).toBe('bg-purple-100 text-purple-700');
    });

    it('should return green colors for automatic type', () => {
      expect(getTypeColor('automatic')).toBe('bg-green-100 text-green-700');
    });

    it('should return blue colors for unknown type', () => {
      expect(getTypeColor('unknown')).toBe('bg-blue-100 text-blue-700');
    });
  });

  describe('getPriorityColor', () => {
    it('should return gray colors for low priority', () => {
      expect(getPriorityColor('low')).toBe('bg-gray-100 text-gray-700');
    });

    it('should return yellow colors for medium priority', () => {
      expect(getPriorityColor('medium')).toBe('bg-yellow-100 text-yellow-700');
    });

    it('should return orange colors for high priority', () => {
      expect(getPriorityColor('high')).toBe('bg-orange-100 text-orange-700');
    });

    it('should return red colors for urgent priority', () => {
      expect(getPriorityColor('urgent')).toBe('bg-red-100 text-red-700');
    });

    it('should return gray colors for unknown priority', () => {
      expect(getPriorityColor('unknown')).toBe('bg-gray-100 text-gray-700');
    });
  });

  describe('filterActiveTasks', () => {
    const MY_ID = 42;
    const OTHER_ID = 999;

    const makeTask = (id: string, overrides: Partial<Task> = {}): Task => ({
      id,
      title: `Task ${id}`,
      description: `Description ${id}`,
      status: 'pending',
      priority: 'medium',
      type: 'manual',
      createdAt: new Date(),
      history: [],
      apiData: { caregiverId: Number(id), employeeId: MY_ID },
      ...overrides,
    });

    it('should filter out completed tasks', () => {
      const tasks = [makeTask('1', { status: 'completed' })];
      const result = filterActiveTasks(tasks, new Set(), MY_ID);
      expect(result).toHaveLength(0);
    });

    it('should filter out cancelled tasks', () => {
      const tasks = [makeTask('1', { status: 'cancelled' })];
      const result = filterActiveTasks(tasks, new Set(), MY_ID);
      expect(result).toHaveLength(0);
    });

    it('should include tasks assigned to my employeeId', () => {
      const tasks = [makeTask('1')];
      const result = filterActiveTasks(tasks, new Set(), MY_ID);
      expect(result).toHaveLength(1);
    });

    it('should exclude tasks assigned to other employeeId', () => {
      const tasks = [makeTask('1', { apiData: { caregiverId: 1, employeeId: OTHER_ID } })];
      const result = filterActiveTasks(tasks, new Set(), MY_ID);
      expect(result).toHaveLength(0);
    });

    it('should include unassigned tasks (no employeeId)', () => {
      const tasks = [makeTask('1', { apiData: { caregiverId: 1, employeeId: null } })];
      const result = filterActiveTasks(tasks, new Set(), MY_ID);
      expect(result).toHaveLength(1);
    });

    // Leak protection: API-confirmed assignment to someone else wins over takenTasks.
    // Previously this returned the task (leak bug); now we hide it.
    it('should HIDE tasks assigned to someone else even if id is in takenTasks (leak protection)', () => {
      const tasks = [makeTask('1', { apiData: { caregiverId: 1, employeeId: OTHER_ID } })];
      const result = filterActiveTasks(tasks, new Set(['1']), MY_ID);
      expect(result).toHaveLength(0);
    });

    it('should include taken tasks when employeeId not yet set (optimistic claim before API ack)', () => {
      const tasks = [makeTask('1', { apiData: { caregiverId: 1, employeeId: null } })];
      const result = filterActiveTasks(tasks, new Set(['1']), MY_ID);
      expect(result).toHaveLength(1);
    });

    it('should include taken tasks when employeeId already matches me', () => {
      const tasks = [makeTask('1', { apiData: { caregiverId: 1, employeeId: MY_ID } })];
      const result = filterActiveTasks(tasks, new Set(['1']), MY_ID);
      expect(result).toHaveLength(1);
    });

    it('should include tasks without apiData (no employeeId)', () => {
      const tasks = [makeTask('1', { apiData: undefined })];
      const result = filterActiveTasks(tasks, new Set(), MY_ID);
      expect(result).toHaveLength(1);
    });
  });

  describe('filterActiveTasks — SA role (foreign applications)', () => {
    const MY_ID = 42;      // zwykły rekruter
    const OTHER_ID = 999;
    const ADRIANA_ID = 32459;

    const foreignInterest = (id: string, extra: Partial<Task['apiData']> = {}): Task => ({
      id, title: `T${id}`, description: '', status: 'pending', priority: 'medium',
      type: 'manual', createdAt: new Date(), history: [],
      apiData: { caregiverId: Number(id), serviceAgencyId: 3, callbackType: 'interest', employeeId: null, ...extra },
    });

    it('non-Vitanas interest unassigned → HIDDEN for a regular recruiter', () => {
      const result = filterActiveTasks([foreignInterest('1')], new Set(), MY_ID, false);
      expect(result).toHaveLength(0);
    });

    it('non-Vitanas interest unassigned → VISIBLE for the SA recruiter (Adriana)', () => {
      const result = filterActiveTasks([foreignInterest('1')], new Set(), ADRIANA_ID, true);
      expect(result).toHaveLength(1);
    });

    it('non-Vitanas interest assigned to X → visible for X, hidden for Adriana', () => {
      const t = foreignInterest('1', { employeeId: OTHER_ID });
      expect(filterActiveTasks([t], new Set(), OTHER_ID, false)).toHaveLength(1); // X sees it
      expect(filterActiveTasks([t], new Set(), ADRIANA_ID, true)).toHaveLength(0); // not Adriana's
    });

    it('Vitanas (sa=1) interest unassigned → visible for regular (unchanged)', () => {
      const t = foreignInterest('1', { serviceAgencyId: 1 });
      expect(filterActiveTasks([t], new Set(), MY_ID, false)).toHaveLength(1);
    });

    it('Vitanas (sa=1) interest unassigned → visible for Adriana too', () => {
      const t = foreignInterest('1', { serviceAgencyId: 1 });
      expect(filterActiveTasks([t], new Set(), ADRIANA_ID, true)).toHaveLength(1);
    });

    it('Vitanas callback assigned to X → hidden for Adriana', () => {
      const t = foreignInterest('1', { serviceAgencyId: 1, employeeId: OTHER_ID });
      expect(filterActiveTasks([t], new Set(), ADRIANA_ID, true)).toHaveLength(0);
    });

    it('non-Vitanas GENERAL (not interest) unassigned → visible for regular and Adriana', () => {
      const t = foreignInterest('1', { callbackType: 'general' });
      expect(filterActiveTasks([t], new Set(), MY_ID, false)).toHaveLength(1);
      expect(filterActiveTasks([t], new Set(), ADRIANA_ID, true)).toHaveLength(1);
    });

    it('caregiver assigned to Adriana (any SA/type) → visible for her', () => {
      const mine = foreignInterest('1', { serviceAgencyId: 1, callbackType: 'general', employeeId: ADRIANA_ID });
      expect(filterActiveTasks([mine], new Set(), ADRIANA_ID, true)).toHaveLength(1);
    });

    it('serviceAgencyId null → treated as Vitanas (visible for regular and Adriana)', () => {
      const t = foreignInterest('1', { serviceAgencyId: null });
      expect(filterActiveTasks([t], new Set(), MY_ID, false)).toHaveLength(1);
      expect(filterActiveTasks([t], new Set(), ADRIANA_ID, true)).toHaveLength(1);
    });
  });

  describe('sortTasksByPriority', () => {
    const mockTasks: Task[] = [
      {
        id: '1',
        title: 'Task 1',
        description: 'Description 1',
        status: 'pending',
        priority: 'medium',
        type: 'manual',
        createdAt: new Date(),
        history: [],
        dueDate: new Date('2024-01-15T10:00:00Z')
      },
      {
        id: '2',
        title: 'Task 2',
        description: 'Description 2',
        status: 'in_progress',
        priority: 'low',
        type: 'manual',
        createdAt: new Date(),
        history: [],
        dueDate: new Date('2024-01-16T10:00:00Z')
      },
      {
        id: '3',
        title: 'Task 3',
        description: 'Description 3',
        status: 'pending',
        priority: 'urgent',
        type: 'manual',
        createdAt: new Date(),
        history: [],
        dueDate: new Date('2024-01-14T10:00:00Z')
      }
    ];

    it('should prioritize in_progress tasks', () => {
      const result = sortTasksByPriority(mockTasks);
      expect(result[0].status).toBe('in_progress');
    });

    it('should sort tasks by due date when both have dates', () => {
      const pendingTasks = mockTasks.filter(t => t.status === 'pending');
      const result = sortTasksByPriority(pendingTasks);
      expect(result[0].id).toBe('3'); // Earlier due date
      expect(result[1].id).toBe('1'); // Later due date
    });

    it('should prioritize tasks with due dates over those without', () => {
      const taskWithoutDate = {
        ...mockTasks[0],
        id: '4',
        dueDate: undefined
      };
      const mixedTasks = [taskWithoutDate, mockTasks[2]];
      const result = sortTasksByPriority(mixedTasks);
      expect(result[0].dueDate).toBeDefined();
    });

    it('should sort by priority when both tasks have no due date', () => {
      const tasksWithoutDates = [
        {
          ...mockTasks[0],
          id: '4',
          dueDate: undefined,
          priority: 'low' as const
        },
        {
          ...mockTasks[1],
          id: '5',
          dueDate: undefined,
          priority: 'urgent' as const,
          status: 'pending' as const
        }
      ];
      const result = sortTasksByPriority(tasksWithoutDates);
      expect(result[0].priority).toBe('urgent');
    });
  });

  describe('sortTasksByPriority - Manual callback priority (recruiter-set, due soon)', () => {
    const makeTask = (id: string, overrides: Partial<Task> = {}): Task => ({
      id,
      title: `Task ${id}`,
      description: '',
      status: 'pending',
      priority: 'medium',
      type: 'manual',
      createdAt: new Date(),
      history: [],
      ...overrides,
    });

    it('should prioritize Manual task due in 3 min over Interest task due now', () => {
      const now = Date.now();
      const manualTask = makeTask('manual', {
        dueDate: new Date(now + 3 * 60 * 1000), // due in 3 min
        apiData: { caregiverId: 1, callbackSource: 'Manual' },
      });
      const interestTask = makeTask('interest', {
        dueDate: new Date(now - 1000), // due now/past
        apiData: { caregiverId: 2, callbackSource: 'Interest' },
      });
      const result = sortTasksByPriority([interestTask, manualTask]);
      expect(result[0].id).toBe('manual');
      expect(result[1].id).toBe('interest');
    });

    it('should NOT prioritize Manual task due in 2 hours over Interest task due now', () => {
      const now = Date.now();
      const manualTaskFuture = makeTask('manual', {
        dueDate: new Date(now + 2 * 60 * 60 * 1000), // due in 2h
        apiData: { caregiverId: 1, callbackSource: 'Manual' },
      });
      const interestTaskDue = makeTask('interest', {
        dueDate: new Date(now - 1000), // due now/past
        apiData: { caregiverId: 2, callbackSource: 'Interest' },
      });
      const result = sortTasksByPriority([manualTaskFuture, interestTaskDue]);
      expect(result[0].id).toBe('interest');
      expect(result[1].id).toBe('manual');
    });

    it('should NOT prioritize Manual-due-soon over in_progress task', () => {
      const now = Date.now();
      const manualTask = makeTask('manual', {
        dueDate: new Date(now + 3 * 60 * 1000),
        apiData: { caregiverId: 1, callbackSource: 'Manual' },
      });
      const inProgressTask = makeTask('inprogress', {
        status: 'in_progress',
        dueDate: new Date(now + 60 * 60 * 1000), // due in 1h
      });
      const result = sortTasksByPriority([manualTask, inProgressTask]);
      expect(result[0].id).toBe('inprogress');
      expect(result[1].id).toBe('manual');
    });

    it('should NOT prioritize Manual-due-soon over boosted task', () => {
      const now = Date.now();
      const manualTask = makeTask('manual', {
        dueDate: new Date(now + 3 * 60 * 1000),
        apiData: { caregiverId: 1, callbackSource: 'Manual' },
      });
      const boostedTask = makeTask('boosted', {
        priority: 'boosted',
        dueDate: new Date(now + 60 * 60 * 1000),
      });
      const result = sortTasksByPriority([manualTask, boostedTask]);
      expect(result[0].id).toBe('boosted');
      expect(result[1].id).toBe('manual');
    });

    it('should sort two Manual-due-soon tasks by dueDate ascending', () => {
      const now = Date.now();
      const laterManual = makeTask('later', {
        dueDate: new Date(now + 4 * 60 * 1000),
        apiData: { caregiverId: 1, callbackSource: 'Manual' },
      });
      const earlierManual = makeTask('earlier', {
        dueDate: new Date(now + 1 * 60 * 1000),
        apiData: { caregiverId: 2, callbackSource: 'Manual' },
      });
      const result = sortTasksByPriority([laterManual, earlierManual]);
      expect(result[0].id).toBe('earlier');
      expect(result[1].id).toBe('later');
    });

    it('should prioritize Manual due 1 min ago over Manual due in 4 min', () => {
      const now = Date.now();
      const pastManual = makeTask('past', {
        dueDate: new Date(now - 60 * 1000),
        apiData: { caregiverId: 1, callbackSource: 'Manual' },
      });
      const futureManual = makeTask('future', {
        dueDate: new Date(now + 4 * 60 * 1000),
        apiData: { caregiverId: 2, callbackSource: 'Manual' },
      });
      const result = sortTasksByPriority([futureManual, pastManual]);
      expect(result[0].id).toBe('past');
      expect(result[1].id).toBe('future');
    });
  });

  describe('sortTasksByPriority - survey tier (between overdue reapply and Manual)', () => {
    const makeTask = (id: string, overrides: Partial<Task> = {}): Task => ({
      id,
      title: `Task ${id}`,
      description: '',
      status: 'pending',
      priority: 'medium',
      type: 'manual',
      createdAt: new Date(),
      history: [],
      ...overrides,
    });

    it('due survey beats Manual due soon', () => {
      const now = Date.now();
      const survey = makeTask('survey', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 1, callbackType: 'survey' },
      });
      const manual = makeTask('manual', {
        dueDate: new Date(now + 3 * 60 * 1000),
        apiData: { caregiverId: 2, callbackSource: 'Manual' },
      });
      expect(sortTasksByPriority([manual, survey])[0].id).toBe('survey');
    });

    it('due survey beats a due process callback', () => {
      const now = Date.now();
      const survey = makeTask('survey', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 1, callbackType: 'survey' },
      });
      const preArrival = makeTask('pre_arrival', {
        dueDate: new Date(now - 60 * 60 * 1000),
        apiData: { caregiverId: 2, callbackType: 'pre_arrival' },
      });
      expect(sortTasksByPriority([preArrival, survey])[0].id).toBe('survey');
    });

    it('overdue reapply still beats a due survey', () => {
      const now = Date.now();
      const survey = makeTask('survey', {
        dueDate: new Date(now - 60 * 60 * 1000),
        apiData: { caregiverId: 1, callbackType: 'survey' },
      });
      const reapply = makeTask('reapply', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 2, callbackType: 'reapply' },
      });
      expect(sortTasksByPriority([survey, reapply])[0].id).toBe('reapply');
    });

    it('in_progress still beats a due survey', () => {
      const now = Date.now();
      const survey = makeTask('survey', {
        dueDate: new Date(now - 60 * 60 * 1000),
        apiData: { caregiverId: 1, callbackType: 'survey' },
      });
      const inProgress = makeTask('busy', {
        status: 'in_progress',
        dueDate: new Date(now + 60 * 60 * 1000),
      });
      expect(sortTasksByPriority([survey, inProgress])[0].id).toBe('busy');
    });

    it('a survey scheduled in the future does NOT jump the queue', () => {
      const now = Date.now();
      const futureSurvey = makeTask('survey', {
        dueDate: new Date(now + 14 * 24 * 60 * 60 * 1000),
        apiData: { caregiverId: 1, callbackType: 'survey' },
      });
      const manual = makeTask('manual', {
        dueDate: new Date(now + 3 * 60 * 1000),
        apiData: { caregiverId: 2, callbackSource: 'Manual' },
      });
      expect(sortTasksByPriority([futureSurvey, manual])[0].id).toBe('manual');
    });

    it('two due surveys sort oldest first', () => {
      const now = Date.now();
      const older = makeTask('older', {
        dueDate: new Date(now - 60 * 60 * 1000),
        apiData: { caregiverId: 1, callbackType: 'survey' },
      });
      const newer = makeTask('newer', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 2, callbackType: 'survey' },
      });
      expect(sortTasksByPriority([newer, older])[0].id).toBe('older');
    });
  });

  describe('sortTasksByPriority - new callback types (reapply, pre_*)', () => {
    const makeTask = (id: string, overrides: Partial<Task> = {}): Task => ({
      id,
      title: `Task ${id}`,
      description: '',
      status: 'pending',
      priority: 'medium',
      type: 'manual',
      createdAt: new Date(),
      history: [],
      ...overrides,
    });

    it('overdue reapply beats Manual (due in 3 min)', () => {
      const now = Date.now();
      const reapply = makeTask('reapply', {
        dueDate: new Date(now - 1000), // overdue
        apiData: { caregiverId: 1, callbackType: 'reapply' },
      });
      const manual = makeTask('manual', {
        dueDate: new Date(now + 3 * 60 * 1000),
        apiData: { caregiverId: 2, callbackSource: 'Manual' },
      });
      const result = sortTasksByPriority([manual, reapply]);
      expect(result[0].id).toBe('reapply');
      expect(result[1].id).toBe('manual');
    });

    it('overdue reapply beats overdue pre_arrival', () => {
      const now = Date.now();
      const reapply = makeTask('reapply', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 1, callbackType: 'reapply' },
      });
      const preArrival = makeTask('pre_arrival', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 2, callbackType: 'pre_arrival' },
      });
      const result = sortTasksByPriority([preArrival, reapply]);
      expect(result[0].id).toBe('reapply');
      expect(result[1].id).toBe('pre_arrival');
    });

    it('NON-overdue reapply does NOT jump to tier 3 (sorts by dueDate)', () => {
      const now = Date.now();
      const futureReapply = makeTask('reapply', {
        dueDate: new Date(now + 60 * 60 * 1000), // 1h in the future, not overdue
        apiData: { caregiverId: 1, callbackType: 'reapply' },
      });
      const manualSoon = makeTask('manual', {
        dueDate: new Date(now + 3 * 60 * 1000),
        apiData: { caregiverId: 2, callbackSource: 'Manual' },
      });
      const result = sortTasksByPriority([futureReapply, manualSoon]);
      expect(result[0].id).toBe('manual'); // manual-5min wins; reapply not overdue
    });

    it('Manual (due in 3 min) beats pre_arrival (due now)', () => {
      const now = Date.now();
      const manual = makeTask('manual', {
        dueDate: new Date(now + 3 * 60 * 1000),
        apiData: { caregiverId: 1, callbackSource: 'Manual' },
      });
      const preArrival = makeTask('pre_arrival', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 2, callbackType: 'pre_arrival' },
      });
      const result = sortTasksByPriority([preArrival, manual]);
      expect(result[0].id).toBe('manual');
      expect(result[1].id).toBe('pre_arrival');
    });

    it('pre_departure (due now) beats Interest (due now)', () => {
      const now = Date.now();
      const preDeparture = makeTask('pre_departure', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 1, callbackType: 'pre_departure' },
      });
      const interest = makeTask('interest', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 2, callbackSource: 'Interest', callbackType: 'interest' },
      });
      const result = sortTasksByPriority([interest, preDeparture]);
      expect(result[0].id).toBe('pre_departure');
      expect(result[1].id).toBe('interest');
    });

    it('post_arrival (future) does NOT get tier 5 priority', () => {
      const now = Date.now();
      const futurePostArrival = makeTask('postarr', {
        dueDate: new Date(now + 2 * 60 * 60 * 1000), // due in 2h
        apiData: { caregiverId: 1, callbackType: 'post_arrival' },
      });
      const interestDueNow = makeTask('interest', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 2, callbackSource: 'Interest', callbackType: 'interest' },
      });
      const result = sortTasksByPriority([futurePostArrival, interestDueNow]);
      // interest (due) wins over post_arrival (not yet due)
      expect(result[0].id).toBe('interest');
    });

    it('three reapply tasks sort by dueDate ascending', () => {
      const now = Date.now();
      const r1 = makeTask('r1', {
        dueDate: new Date(now - 10 * 1000),
        apiData: { caregiverId: 1, callbackType: 'reapply' },
      });
      const r2 = makeTask('r2', {
        dueDate: new Date(now - 60 * 1000),
        apiData: { caregiverId: 2, callbackType: 'reapply' },
      });
      const r3 = makeTask('r3', {
        dueDate: new Date(now - 30 * 1000),
        apiData: { caregiverId: 3, callbackType: 'reapply' },
      });
      const result = sortTasksByPriority([r1, r2, r3]);
      expect(result.map(t => t.id)).toEqual(['r2', 'r3', 'r1']);
    });

    it('boosted still beats reapply', () => {
      const now = Date.now();
      const boosted = makeTask('boosted', {
        priority: 'boosted',
        dueDate: new Date(now + 60 * 60 * 1000),
      });
      const reapply = makeTask('reapply', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 1, callbackType: 'reapply' },
      });
      const result = sortTasksByPriority([reapply, boosted]);
      expect(result[0].id).toBe('boosted');
    });

    it('in_progress still beats reapply', () => {
      const now = Date.now();
      const inProgress = makeTask('inprog', {
        status: 'in_progress',
        dueDate: new Date(now + 60 * 60 * 1000),
      });
      const reapply = makeTask('reapply', {
        dueDate: new Date(now - 1000),
        apiData: { caregiverId: 1, callbackType: 'reapply' },
      });
      const result = sortTasksByPriority([reapply, inProgress]);
      expect(result[0].id).toBe('inprog');
    });
  });

  describe('getProcessedTasks', () => {
    const MY_ID = 42;

    const makeTask = (id: string, overrides: Partial<Task> = {}): Task => ({
      id,
      title: `Task ${id}`,
      description: `Description ${id}`,
      status: 'pending',
      priority: 'medium',
      type: 'manual',
      createdAt: new Date(),
      history: [],
      apiData: { caregiverId: Number(id), employeeId: MY_ID },
      ...overrides,
    });

    it('should return the next task and upcoming tasks', () => {
      const tasks = [
        makeTask('1', { dueDate: new Date('2024-01-15T10:00:00Z') }),
        makeTask('2', { status: 'completed' }),
        makeTask('3', { priority: 'urgent', dueDate: new Date('2024-01-14T10:00:00Z') }),
      ];
      const result = getProcessedTasks(tasks, new Set(), MY_ID);
      expect(result.nextTask).toBeDefined();
      expect(result.nextTask?.id).toBe('3');
      expect(result.upcomingTasks).toHaveLength(1);
      expect(result.upcomingTasks[0].id).toBe('1');
    });

    it('should return null for nextTask when no active tasks', () => {
      const tasks = [makeTask('1', { status: 'completed' }), makeTask('2', { status: 'completed' })];
      const result = getProcessedTasks(tasks, new Set(), MY_ID);
      expect(result.nextTask).toBeNull();
      expect(result.upcomingTasks).toHaveLength(0);
    });

    it('should return empty upcoming tasks when only one active task', () => {
      const tasks = [makeTask('1', { dueDate: new Date('2024-01-15T10:00:00Z') })];
      const result = getProcessedTasks(tasks, new Set(), MY_ID);
      expect(result.nextTask).toBeDefined();
      expect(result.upcomingTasks).toHaveLength(0);
    });

    it('should hide all far future tasks when showFutureTasks is false', () => {
      const farFutureDate = new Date();
      farFutureDate.setDate(farFutureDate.getDate() + 10);

      const tasks = [
        makeTask('1', { status: 'in_progress', dueDate: new Date() }),
        makeTask('2', { priority: 'high', dueDate: farFutureDate }),
        makeTask('3', { dueDate: farFutureDate }),
      ];

      const result = getProcessedTasks(tasks, new Set(), MY_ID, false);
      expect(result.nextTask?.id).toBe('1');
      expect(result.upcomingTasks).toHaveLength(0);
      expect(result.hiddenFutureTasksCount).toBe(2);
    });
  });

  describe('isTaskDueToday', () => {
    it('should return true for tasks due today', () => {
      const today = new Date();
      const taskDueToday: Task = {
        id: '1',
        title: 'Test Task',
        description: 'Description',
        status: 'pending',
        priority: 'medium',
        type: 'manual',
        assignedTo: undefined,
        createdAt: new Date(),
        history: [],
        dueDate: today
      };

      expect(isTaskDueToday(taskDueToday)).toBe(true);
    });

    it('should return false for tasks due tomorrow', () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      
      const taskDueTomorrow: Task = {
        id: '1',
        title: 'Test Task',
        description: 'Description',
        status: 'pending',
        priority: 'medium',
        type: 'manual',
        assignedTo: undefined,
        createdAt: new Date(),
        history: [],
        dueDate: tomorrow
      };

      expect(isTaskDueToday(taskDueTomorrow)).toBe(false);
    });

    it('should return false for tasks due yesterday', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      
      const taskDueYesterday: Task = {
        id: '1',
        title: 'Test Task',
        description: 'Description',
        status: 'pending',
        priority: 'medium',
        type: 'manual',
        assignedTo: undefined,
        createdAt: new Date(),
        history: [],
        dueDate: yesterday
      };

      expect(isTaskDueToday(taskDueYesterday)).toBe(false);
    });

    it('should return false for tasks with no due date', () => {
      const taskWithoutDueDate: Task = {
        id: '1',
        title: 'Test Task',
        description: 'Description',
        status: 'pending',
        priority: 'medium',
        type: 'manual',
        assignedTo: undefined,
        createdAt: new Date(),
        history: [],
        dueDate: undefined
      };

      expect(isTaskDueToday(taskWithoutDueDate)).toBe(false);
    });
  });
});
describe('getCallbackLabel', () => {
  const withApi = (apiData: Partial<NonNullable<Task['apiData']>>) => ({ apiData: { caregiverId: 1, ...apiData } }) as Task;

  it('labels by tier: recruiter source wins, process types share a colour, backlog gets none', () => {
    expect(getCallbackLabel(withApi({ callbackSource: 'Manual', callbackType: 'manual' }))?.text).toBe('Rekruter');
    expect(getCallbackLabel(withApi({ callbackType: 'post_arrival' }))?.text).toBe('Anreise');
    expect(getCallbackLabel(withApi({ callbackType: 'pre_departure' }))?.text).toBe('Abreise');
    expect(getCallbackLabel(withApi({ callbackType: 'general', callbackSource: 'System' }))).toBeNull();
  });
});
