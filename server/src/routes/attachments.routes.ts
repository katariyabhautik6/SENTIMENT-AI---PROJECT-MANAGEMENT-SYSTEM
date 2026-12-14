import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import { Attachment } from '../models/Attachment.js';
import { Project } from '../models/Project.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { buildProjectVisibilityFilter, canManageProject, canViewProject } from '../services/projectAccess.js';
import { deleteStoredFile, LOCAL_UPLOAD_DIR, resolveLocalFilePath } from '../services/storage.js';
import { recordTaskActivity } from '../services/taskAccess.js';

const UPLOAD_DIR = LOCAL_UPLOAD_DIR;

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    const key = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
    cb(null, key);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
});

const router = Router();

router.use(requireAuth);

// GET /api/attachments — Central Files & Documents repository scoped to authorized projects
router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const search = String(req.query.search ?? '').trim();
    const projectId = String(req.query.projectId ?? '').trim();
    const fileType = String(req.query.fileType ?? '').trim();
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20)));

    const visFilter = buildProjectVisibilityFilter(auth, 'all');
    const authorizedProjects = await Project.find(visFilter).select('_id').lean();
    const authorizedProjectIds = authorizedProjects.map((p) => p._id);

    const clauses: Record<string, unknown>[] = [{ projectId: { $in: authorizedProjectIds } }];
    if (projectId && mongoose.isValidObjectId(projectId)) {
      if (!authorizedProjectIds.some((id) => id.toString() === projectId)) {
        res.status(403).json({ success: false, message: 'Forbidden: unauthorized project.' });
        return;
      }
      clauses.push({ projectId });
    }
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      clauses.push({ fileName: regex });
    }
    if (fileType) {
      const mimePrefix =
        fileType === 'image'
          ? /^image\//i
          : fileType === 'pdf'
          ? /^application\/pdf$/i
          : fileType === 'document'
          ? /(word|excel|text|csv)/i
          : null;
      if (mimePrefix) clauses.push({ mimeType: mimePrefix });
    }

    const filter = clauses.length === 1 ? clauses[0] : { $and: clauses };

    const [total, items] = await Promise.all([
      Attachment.countDocuments(filter),
      Attachment.find(filter)
        .populate('projectId', 'name projectCode')
        .populate('taskId', 'taskKey title')
        .populate('uploadedBy', 'fullName employeeId')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    res.json({
      success: true,
      data: {
        items: items.map((a) => {
          const proj = a.projectId as unknown as {
            _id: { toString(): string };
            name: string;
            projectCode: string;
          } | null;
          const task = a.taskId as unknown as {
            _id: { toString(): string };
            taskKey: string;
            title: string;
          } | null;
          const uploader = a.uploadedBy as unknown as {
            _id: { toString(): string };
            fullName: string;
            employeeId: string;
          } | null;
          return {
            id: a._id.toString(),
            fileName: a.fileName,
            mimeType: a.mimeType,
            fileSize: a.fileSize,
            project: proj
              ? { id: proj._id.toString(), name: proj.name, projectCode: proj.projectCode }
              : null,
            task: task
              ? { id: task._id.toString(), taskKey: task.taskKey, title: task.title }
              : null,
            uploadedBy: uploader
              ? { id: uploader._id.toString(), fullName: uploader.fullName, employeeId: uploader.employeeId }
              : null,
            createdAt: a.createdAt,
          };
        }),
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/attachments
router.post('/', (req, res, next) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      res.status(400).json({
        success: false,
        message: uploadErr instanceof Error ? uploadErr.message : 'File upload failed.',
      });
      return;
    }

    try {
      const auth = req.authUser!;
      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: 'No file attached.' });
        return;
      }

      const projectId = String(req.body.projectId ?? '').trim();
      const taskId = String(req.body.taskId ?? '').trim() || null;
      const reportId = String(req.body.reportId ?? '').trim() || null;

      if (!projectId) {
        fs.unlink(file.path, () => {});
        res.status(400).json({ success: false, message: 'projectId is required.' });
        return;
      }

      const project = await Project.findById(projectId);
      if (!project || !(await canViewProject(auth, project))) {
        fs.unlink(file.path, () => {});
        res.status(403).json({
          success: false,
          message: 'Forbidden: you do not have access to upload to this project.',
        });
        return;
      }

      if (taskId) {
        const taskExists = await ProjectTask.exists({ _id: taskId, projectId });
        if (!taskExists) {
          fs.unlink(file.path, () => {});
          res.status(404).json({ success: false, message: 'Target task not found in project.' });
          return;
        }
      }

      const safeDisplayName = path.basename(file.originalname).slice(0, 200);
      const attachment = await Attachment.create({
        fileName: safeDisplayName,
        mimeType: file.mimetype,
        fileSize: file.size,
        storageKey: file.filename,
        uploadedBy: auth.id,
        projectId: project._id,
        taskId,
        reportId,
      });

      if (taskId) {
        await recordTaskActivity({
          taskId,
          actorId: auth.id,
          action: 'ATTACHMENT_UPLOADED',
          newValue: safeDisplayName,
        });
      }

      res.status(201).json({
        success: true,
        data: {
          attachment: {
            id: attachment._id.toString(),
            fileName: attachment.fileName,
            mimeType: attachment.mimeType,
            fileSize: attachment.fileSize,
            createdAt: attachment.createdAt,
          },
        },
      });
    } catch (err) {
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      next(err);
    }
  });
});

// GET /api/attachments/:id — Permission-verified download / inline preview
router.get('/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const attachment = await Attachment.findById(req.params.id).lean();
    if (!attachment) {
      res.status(404).json({ success: false, message: 'Attachment not found.' });
      return;
    }

    const project = await Project.findById(attachment.projectId).lean();
    if (!project || !(await canViewProject(auth, project))) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have permission to access this attachment.',
      });
      return;
    }

    const filePath = resolveLocalFilePath(attachment.storageKey);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ success: false, message: 'Stored file not found on server.' });
      return;
    }

    const disposition = req.query.preview === 'true' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', attachment.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${attachment.fileName.replace(/"/g, '')}"`
    );
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/attachments/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const attachment = await Attachment.findById(req.params.id);
    if (!attachment) {
      res.status(404).json({ success: false, message: 'Attachment not found.' });
      return;
    }

    const project = await Project.findById(attachment.projectId);
    const isManager = project ? await canManageProject(auth, project) : false;
    const isUploader = attachment.uploadedBy.toString() === auth.id;

    if (!isManager && !isUploader && auth.roleName !== 'ADMIN') {
      res.status(403).json({
        success: false,
        message: 'Forbidden: only the uploader or a project manager can delete this attachment.',
      });
      return;
    }

    deleteStoredFile(attachment.storageKey);

    await Attachment.deleteOne({ _id: attachment._id });
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

export default router;
