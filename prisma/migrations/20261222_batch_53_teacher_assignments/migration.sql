-- CreateTable
CREATE TABLE "CourseTeacherAssignment" (
    "id" TEXT NOT NULL,
    "adminProfileId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseTeacherAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CourseTeacherAssignment_courseId_idx" ON "CourseTeacherAssignment"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "CourseTeacherAssignment_adminProfileId_courseId_key" ON "CourseTeacherAssignment"("adminProfileId", "courseId");

-- AddForeignKey
ALTER TABLE "CourseTeacherAssignment" ADD CONSTRAINT "CourseTeacherAssignment_adminProfileId_fkey" FOREIGN KEY ("adminProfileId") REFERENCES "AdminProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseTeacherAssignment" ADD CONSTRAINT "CourseTeacherAssignment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
