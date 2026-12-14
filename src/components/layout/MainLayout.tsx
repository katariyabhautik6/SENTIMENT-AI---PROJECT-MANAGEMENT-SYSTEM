import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { SearchInput } from '@/components/common/SearchInput';
import { CreateProjectModal } from '@/components/dashboard/CreateProjectModal';
import { ProjectDetailModal } from '@/components/dashboard/ProjectDetailModal';
import { TaskDetailModal } from '@/components/dashboard/TaskDetailModal';
import { Header } from '@/components/layout/Header';
import { Sidebar } from '@/components/layout/Sidebar';
import { useDashboard } from '@/hooks/useDashboardState';

export function MainLayout() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const { globalSearch, setGlobalSearch } = useDashboard();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      <Sidebar
        isCollapsed={isCollapsed}
        onToggleCollapse={() => setIsCollapsed((prev) => !prev)}
        isMobileOpen={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
      />

      <div
        className={`flex min-w-0 flex-1 flex-col transition-all duration-200 ${
          isCollapsed ? 'lg:pl-[74px]' : 'lg:pl-[256px]'
        }`}
      >
        <Header onOpenMobileNav={() => setIsMobileOpen(true)} />

        {/* Mobile/Tablet search bar below header */}
        <div className="border-b border-slate-200/70 bg-white px-4 py-2.5 md:hidden">
          <SearchInput
            value={globalSearch}
            onChange={setGlobalSearch}
            placeholder="Search projects, tasks, people..."
            ariaLabel="Mobile global search"
          />
        </div>

        <main className="flex-1 p-3.5 sm:p-6">
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Global Interactive Modals */}
      <CreateProjectModal />
      <ProjectDetailModal />
      <TaskDetailModal />
    </div>
  );
}
