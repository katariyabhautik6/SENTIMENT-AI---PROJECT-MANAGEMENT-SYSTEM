import mongoose from 'mongoose';
import { Project } from '../models/Project.js';
import { ProjectTask } from '../models/ProjectTask.js';

export interface ProjectProgressStats {
  totalTasks: number;
  completedTasks: number;
  progress: number;
}

/**
 * Computes real project progress from database task records:
 * Progress = (Completed Tasks / Total Tasks) * 100
 * Excludes Cancelled tasks and handles 0-task projects safely.
 */
export async function recalculateProjectProgress(
  projectId: string | mongoose.Types.ObjectId
): Promise<ProjectProgressStats> {
  const objectId =
    typeof projectId === 'string' ? new mongoose.Types.ObjectId(projectId) : projectId;

  const counts = await ProjectTask.aggregate<{ _id: string; count: number }>([
    { $match: { projectId: objectId, status: { $ne: 'Cancelled' } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  let totalTasks = 0;
  let completedTasks = 0;

  for (const row of counts) {
    totalTasks += row.count;
    if (row._id === 'Completed') {
      completedTasks += row.count;
    }
  }

  let progress: number;
  if (totalTasks === 0) {
    const proj = await Project.findById(objectId).select('status').lean();
    progress = proj?.status === 'Completed' ? 100 : 0;
  } else {
    progress = Math.round((completedTasks / totalTasks) * 100);
  }

  await Project.findByIdAndUpdate(objectId, { $set: { progress } });

  return { totalTasks, completedTasks, progress };
}
