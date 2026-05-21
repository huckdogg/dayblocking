import type { Schedule, TimeBlock, ScheduleTemplate } from '../types/schedule';

const SCHEDULES_KEY = 'local_schedules';

const getLocalSchedules = (): Schedule[] => {
  const data = localStorage.getItem(SCHEDULES_KEY);
  if (!data) return [];
  try {
    const schedules = JSON.parse(data);
    return schedules.map((s: Schedule) => ({
      ...s,
      createdAt: new Date(s.createdAt),
      updatedAt: new Date(s.updatedAt),
    }));
  } catch {
    return [];
  }
};

const saveLocalSchedules = (schedules: Schedule[]) => {
  localStorage.setItem(SCHEDULES_KEY, JSON.stringify(schedules));
};

/**
 * Save a new schedule
 */
export const saveSchedule = async (
  userId: string,
  scheduleData: {
    name: string;
    description?: string;
    timeBlocks: TimeBlock[];
    isDefault?: boolean;
    isTemplate?: boolean;
    tags?: string[];
  }
): Promise<string> => {
  const schedules = getLocalSchedules();

  if (schedules.length >= 10) {
    throw new Error('Maximum 10 schedules. Delete old schedules to create new ones.');
  }

  const scheduleId = crypto.randomUUID();
  const now = new Date();

  // If this is the first schedule, make it default
  const isDefault = schedules.length === 0 ? true : (scheduleData.isDefault || false);

  const newSchedule: Schedule = {
    id: scheduleId,
    name: scheduleData.name,
    description: scheduleData.description,
    timeBlocks: scheduleData.timeBlocks,
    userId: userId,
    isDefault,
    isTemplate: scheduleData.isTemplate || false,
    createdAt: now,
    updatedAt: now,
    tags: scheduleData.tags || [],
  };

  schedules.push(newSchedule);

  if (isDefault) {
    // Unset other defaults
    for (const s of schedules) {
      if (s.id !== scheduleId) s.isDefault = false;
    }
  }

  saveLocalSchedules(schedules);
  return scheduleId;
};

/**
 * Update an existing schedule
 */
export const updateSchedule = async (
  scheduleId: string,
  userId: string,
  updates: Partial<{
    name: string;
    description: string;
    timeBlocks: TimeBlock[];
    isDefault: boolean;
    tags: string[];
  }>
): Promise<void> => {
  const schedules = getLocalSchedules();
  const index = schedules.findIndex(s => s.id === scheduleId && s.userId === userId);

  if (index === -1) {
    throw new Error('Schedule not found');
  }

  schedules[index] = {
    ...schedules[index],
    ...updates,
    updatedAt: new Date(),
  };

  if (updates.isDefault) {
    for (const s of schedules) {
      if (s.id !== scheduleId && s.userId === userId) s.isDefault = false;
    }
  }

  saveLocalSchedules(schedules);
};

/**
 * Get a single schedule by ID
 */
export const getSchedule = async (
  scheduleId: string,
  userId: string
): Promise<Schedule | null> => {
  const schedules = getLocalSchedules();
  const schedule = schedules.find(s => s.id === scheduleId && s.userId === userId);
  return schedule || null;
};

/**
 * Get all schedules for a user
 */
export const getUserSchedules = async (userId: string): Promise<Schedule[]> => {
  const schedules = getLocalSchedules();
  return schedules.filter(s => s.userId === userId).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
};

/**
 * Get the default schedule for a user
 */
export const getDefaultSchedule = async (userId: string): Promise<Schedule | null> => {
  const schedules = getLocalSchedules();
  const defaultSchedule = schedules.find(s => s.isDefault && s.userId === userId);
  return defaultSchedule || schedules.find(s => s.userId === userId) || null;
};

/**
 * Delete a schedule
 */
export const deleteSchedule = async (
  scheduleId: string,
  userId: string
): Promise<void> => {
  let schedules = getLocalSchedules();
  schedules = schedules.filter(s => !(s.id === scheduleId && s.userId === userId));
  saveLocalSchedules(schedules);
};

/**
 * Set a schedule as the default
 */
export const setDefaultSchedule = async (
  scheduleId: string,
  userId: string
): Promise<void> => {
  const schedules = getLocalSchedules();
  for (const s of schedules) {
    if (s.userId === userId) {
      s.isDefault = s.id === scheduleId;
      s.updatedAt = new Date();
    }
  }
  saveLocalSchedules(schedules);
};

/**
 * Duplicate a schedule
 */
export const duplicateSchedule = async (
  scheduleId: string,
  userId: string,
  newName?: string
): Promise<string> => {
  const schedule = await getSchedule(scheduleId, userId);
  if (!schedule) {
    throw new Error('Schedule not found');
  }

  return saveSchedule(userId, {
    name: newName || `${schedule.name} (Copy)`,
    description: schedule.description,
    timeBlocks: schedule.timeBlocks,
    isDefault: false,
    isTemplate: false,
    tags: schedule.tags,
  });
};

/**
 * Get all templates for a user
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const getUserTemplates = async (userId: string): Promise<ScheduleTemplate[]> => {
  return []; // Templates not supported in local storage version
};
