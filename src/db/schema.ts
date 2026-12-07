import { relations } from 'drizzle-orm';
import { boolean, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('pg_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default('Mega Member'),
  role: text('role').notNull().default('student'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attendanceRecords = pgTable('attendance_records', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  studentName: text('student_name').notNull(),
  studentCode: text('student_code').notNull().default(''),
  subjectOrGate: text('subject_or_gate').notNull(),
  eventType: text('event_type').notNull().default('present'), // present | absent | late | entry | exit
  status: text('status').notNull().default('verified'), // pending_verification | verified | corrected
  note: text('note').notNull().default(''),
  recordedBy: text('recorded_by').notNull().default('System'),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const campusNotices = pgTable('campus_notices', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  priority: text('priority').notNull().default('normal'),
  targetRole: text('target_role').notNull().default('all'),
  content: text('content').notNull(),
  eventDate: text('event_date').notNull().default(''),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  isPinned: boolean('is_pinned').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assignments = pgTable('assignments', {
  id: serial('id').primaryKey(),
  subject: text('subject').notNull(),
  faculty: text('faculty').notNull().default('BSc.CSIT'),
  semester: text('semester').notNull().default('5th Semester'),
  title: text('title').notNull(),
  instructions: text('instructions').notNull(),
  dueDate: text('due_date').notNull(),
  teacherUid: text('teacher_uid').notNull(),
  teacherName: text('teacher_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assignmentSubmissions = pgTable('assignment_submissions', {
  id: serial('id').primaryKey(),
  assignmentId: integer('assignment_id')
    .references(() => assignments.id, { onDelete: 'cascade' })
    .notNull(),
  studentUid: text('student_uid').notNull(),
  studentName: text('student_name').notNull(),
  studentCode: text('student_code').notNull().default(''),
  submissionText: text('submission_text').notNull().default(''),
  status: text('status').notNull().default('submitted'), // submitted | completed | not_done
  grade: text('grade').notNull().default(''),
  teacherRemark: text('teacher_remark').notNull().default(''),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const assignmentsRelations = relations(assignments, ({ many }) => ({
  submissions: many(assignmentSubmissions),
}));

export const assignmentSubmissionsRelations = relations(assignmentSubmissions, ({ one }) => ({
  assignment: one(assignments, {
    fields: [assignmentSubmissions.assignmentId],
    references: [assignments.id],
  }),
}));
