
if (typeof window !== 'undefined') {
    if (typeof window.apiRequest !== 'function') {
        window.apiRequest = async function apiRequest(action, method = 'GET', body, queryObj) {
            const params = new URLSearchParams();
            params.set('action', action);
            if (queryObj) {
                Object.entries(queryObj).forEach(([k, v]) => {
                    if (v !== undefined && v !== null) params.set(k, v);
                });
            }
            const opts = { method, headers: { 'Content-Type': 'application/json' } };
            if (body) opts.body = JSON.stringify(body);
            const res = await fetch('api.php?' + params.toString(), opts);
            let data = {};
            try { data = await res.json(); } catch (_) {}
            if (!res.ok) return data.error ? data : { error: 'Erro HTTP ' + res.status };
            return data;
        };
    }
    if (typeof apiRequest === 'undefined') {
        var apiRequest = window.apiRequest; 
    }
}

class TaskManager {
    constructor() {
        this.tasks = [];
        this.lookup = { priority: [], type: [], status: [] };
        this.currentFilter = 'all';
        this.currentSort = 'date';
        this.currentDate = new Date();
        this.selectedDate = null;
        this.session = this.getSession();
        this.achievementsKey = 'ltpAchievements';

        this.initializeElements();
        this.attachEventListeners();
        this.setCurrentDate();
        this.checkUserAuth();
        this.bootstrap();
    }

    async bootstrap() {
        try {
            await this.fetchLookups();
            await this.fetchTasks();
        } catch (e) {
            console.error(e);
            this.showNotification('Falha ao carregar dados do servidor', 'error');
        }
        this.displayTasks();
        this.updateStatistics();
        // Sync achievements from current tasks without toasts
        this.syncAchievementsFromProgress(false);
    }

    initializeElements() {
        this.taskInput = document.getElementById('taskInput');
        this.addTaskBtn = document.getElementById('addTaskBtn');
        this.taskDifficulty = document.getElementById('taskDifficulty');
        this.taskDate = document.getElementById('taskDate');
        this.taskCategory = document.getElementById('taskCategory');
        
        this.filterTabs = document.querySelectorAll('.filter-tab');
        this.sortSelect = document.getElementById('sortBy');
        
        this.tasksList = document.getElementById('tasksList');
        this.emptyState = document.getElementById('emptyState');
        
        this.totalTasksEl = document.getElementById('totalTasks');
        this.completedTasksEl = document.getElementById('completedTasks');
        this.pendingTasksEl = document.getElementById('pendingTasks');
        this.progressPercentageEl = document.getElementById('progressPercentage');
        
        this.helpModal = document.getElementById('helpModal');
        this.calendarModal = document.getElementById('calendarModal');
        this.profileModal = document.getElementById('profileModal');
        
        this.welcomeMessage = document.getElementById('welcomeMessage');
        this.userMenuBtn = document.getElementById('userMenuBtn');
        this.userDropdown = document.getElementById('userDropdown');
    this.themeToggle = document.getElementById('themeToggle');
        
        this.taskDate.value = this.formatDate(new Date());
    }

    attachEventListeners() {
        this.addTaskBtn.addEventListener('click', () => this.addTask());
        this.taskInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.addTask();
        });
        
        this.filterTabs.forEach(tab => {
            tab.addEventListener('click', () => this.setFilter(tab.dataset.filter));
        });
        this.sortSelect.addEventListener('change', () => this.setSortBy(this.sortSelect.value));
        
        document.getElementById('clearCompletedBtn').addEventListener('click', () => this.clearCompletedTasks());
        
        document.getElementById('helpBtn').addEventListener('click', () => this.showModal('help'));
        document.getElementById('calendarBtn').addEventListener('click', () => this.showModal('calendar'));
        document.getElementById('profileBtn').addEventListener('click', () => this.showModal('profile'));
        document.getElementById('closeHelpModal').addEventListener('click', () => this.hideModal('help'));
        document.getElementById('closeCalendarModal').addEventListener('click', () => this.hideModal('calendar'));
        document.getElementById('closeProfileModal').addEventListener('click', () => this.hideModal('profile'));
        
        document.getElementById('prevMonth').addEventListener('click', () => this.changeMonth(-1));
        document.getElementById('nextMonth').addEventListener('click', () => this.changeMonth(1));
        
        this.userMenuBtn.addEventListener('click', () => this.toggleUserMenu());
        document.getElementById('logoutBtn').addEventListener('click', () => this.logout());
        if (this.themeToggle) {
            this.themeToggle.addEventListener('click', () => this.toggleTheme());
        }
        
        document.addEventListener('click', (e) => {
            if (!this.userMenuBtn.contains(e.target) && !this.userDropdown.contains(e.target)) {
                this.userDropdown.classList.remove('show');
            }
        });
        
        this.helpModal.addEventListener('click', (e) => {
            if (e.target === this.helpModal) this.hideModal('help');
        });
        this.calendarModal.addEventListener('click', (e) => {
            if (e.target === this.calendarModal) this.hideModal('calendar');
        });
        this.profileModal.addEventListener('click', (e) => {
            if (e.target === this.profileModal) this.hideModal('profile');
        });

        this.initializeProfile();

        this.initializeFooter();

        this.initTheme();
    }

    initTheme() {
        const saved = localStorage.getItem('ltpTheme');
        let theme = saved;
        if (!theme) {
            const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
            theme = prefersDark ? 'dark' : 'light';
        }
        this.applyTheme(theme);
    }
    applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('ltpTheme', theme);
        if (this.themeToggle) {
            const icon = this.themeToggle.querySelector('i');
            if (icon) {
                icon.classList.remove('fa-sun', 'fa-moon');
                icon.classList.add(theme === 'dark' ? 'fa-sun' : 'fa-moon');
            }
        }
        document.body.style.setProperty('--decorative-opacity', theme === 'dark' ? '0.2' : '0.3');
    }
    toggleTheme() {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        const next = current === 'dark' ? 'light' : 'dark';
        this.applyTheme(next);
    }

    async addTask() {
        console.log('Adding task...');
        const text = this.taskInput.value.trim();
        if (!text) {
            this.showNotification('Por favor, digite uma tarefa!', 'error');
            return;
        }
        const userId = this.session?.user?.id;
        if (!userId) {
            this.showNotification('Sessão inválida', 'error');
            return;
        }
        const priorityMap = { easy: 'Baixa', medium: 'Média', hard: 'Alta' };
        const typeMap = { personal: 'Pessoal', work: 'Trabalho', study: 'Estudos', health: 'Saúde', shopping: 'Compras', other: 'Outros' };
        const priorityName = priorityMap[this.taskDifficulty.value];
        const typeName = typeMap[this.taskCategory.value];
        const priority = this.lookup.priority.find(p => p.name === priorityName);
        const type = this.lookup.type.find(t => t.name === typeName);
           console.log('ASDASDAS',{
                user_id: userId,
                description: text,
                type_id: type ? type.id : null,
                priority_id: priority ? priority.id : null,
                due_date: this.taskDate.value
            })
        try {

            console.log('ASDASDAS',{
                user_id: userId,
                description: text,
                type_id: type ? type.id : null,
                priority_id: priority ? priority.id : null,
                due_date: this.taskDate.value
            })
            const resp = await apiRequest('createTask', 'POST', {
                user_id: userId,
                description: text,
                type_id: type ? type.id : null,
                priority_id: priority ? priority.id : null,
                due_date: this.taskDate.value
            });
            if (resp.error) {
                this.showNotification(resp.error, 'error');
                return;
            }
            await this.fetchTasks();
            this.displayTasks();
            this.updateStatistics();
            // Adding a task does not unlock achievements directly, but sets the stage for completion
            this.taskInput.value = '';
            this.taskDate.value = this.formatDate(new Date());
            this.taskDifficulty.value = 'easy';
            this.taskCategory.value = 'personal';
            this.showNotification('Tarefa adicionada com sucesso!', 'success');
        } catch (e) {
            console.error(e);
            this.showNotification('Erro ao salvar tarefa', 'error');
        }
    }

    async deleteTask(taskId, fromCalendar = false) {
        if (!confirm('Deseja realmente excluir esta tarefa?')) return;
        try {
            await apiRequest('deleteTask', 'DELETE', null, { id: taskId });
        } catch (_) {
            this.showNotification('Erro ao excluir', 'error');
        }
        await this.fetchTasks();
        this.displayTasks();
        this.updateStatistics();
        this.showNotification('Tarefa removida!', 'info');
        if (fromCalendar && this.selectedDate) {
            const tasksForDate = this.tasks.filter(task => (task.due_date || task.date) === this.selectedDate);
            this.selectCalendarDate(this.selectedDate, tasksForDate);
            this.generateCalendar();
        }
    }

    async toggleTask(taskId, fromCalendar = false) {
        const task = this.tasks.find(t => t.id == taskId);
        if (!task) return;
        const completedStatus = this.lookup.status.find(s => s.name.toLowerCase().startsWith('conclu'));
        const pendingStatus = this.lookup.status.find(s => s.name.toLowerCase().startsWith('pendente'));
        const newStatusId = task.completed ? (pendingStatus?.id || task.status_id) : (completedStatus?.id || task.status_id);
        try {
            await apiRequest('updateTask', 'PUT', { status_id: newStatusId }, { id: taskId });
            await this.fetchTasks();
            this.displayTasks();
            this.updateStatistics();
            const message = task.completed ? 'Tarefa marcada como pendente' : 'Tarefa concluída! 🎉';
            this.showNotification(message, task.completed ? 'info' : 'success');
            // Check and award achievements after a completion
            if (!task.completed) {
                this.syncAchievementsFromProgress(true);
            }
            if (fromCalendar && this.selectedDate) {
                const tasksForDate = this.tasks.filter(t => (t.due_date || t.date) === this.selectedDate);
                this.selectCalendarDate(this.selectedDate, tasksForDate);
                this.generateCalendar();
            }
        } catch (e) {
            this.showNotification('Erro ao atualizar tarefa', 'error');
        }
    }

    async editTask(taskId) {
        const task = this.tasks.find(t => t.id == taskId);
        if (!task) return;
        const newText = prompt('Editar tarefa:', task.text);
        if (newText && newText.trim() && newText.trim() !== task.text) {
            try {
                await apiRequest('updateTask', 'PUT', { description: newText.trim() }, { id: taskId });
                await this.fetchTasks();
                this.displayTasks();
                this.showNotification('Tarefa atualizada!', 'success');
            } catch (e) {
                this.showNotification('Erro ao atualizar', 'error');
            }
        }
    }

    async clearCompletedTasks() {
        const completedCount = this.tasks.filter(task => task.completed).length;
        if (completedCount === 0) {
            this.showNotification('Nenhuma tarefa concluída para remover', 'info');
            return;
        }
        if (!confirm(`Deseja remover ${completedCount} tarefa(s) concluída(s)?`)) return;
        const toDelete = this.tasks.filter(t => t.completed);
        for (const t of toDelete) {
            try { await apiRequest('deleteTask', 'DELETE', null, { id: t.id }); } catch (_) {}
        }
        await this.fetchTasks();
        this.displayTasks();
        this.updateStatistics();
        this.showNotification(`${completedCount} tarefa(s) removida(s)!`, 'success');
    }

    displayTasks() {
        let filteredTasks = this.getFilteredTasks();
        filteredTasks = this.sortTasks(filteredTasks);

        if (filteredTasks.length === 0) {
            this.showEmptyState();
            return;
        }

        this.hideEmptyState();
        this.tasksList.innerHTML = filteredTasks.map(task => this.createTaskHTML(task)).join('');
        
        this.tasksList.querySelectorAll('.task-item').forEach(item => {
            const taskId = item.dataset.taskId;
            
            item.querySelector('.task-checkbox').addEventListener('click', () => this.toggleTask(taskId));
            item.querySelector('.btn-edit').addEventListener('click', () => this.editTask(taskId));
            item.querySelector('.btn-delete').addEventListener('click', () => this.deleteTask(taskId));
        });
    }

    getFilteredTasks() {
        const today = this.formatDate(new Date());
        
        switch (this.currentFilter) {
            case 'completed':
                return this.tasks.filter(task => task.completed);
            case 'pending':
                return this.tasks.filter(task => !task.completed);
            case 'today':
                return this.tasks.filter(task => task.date === today);
            default:
                return this.tasks;
        }
    }

    sortTasks(tasks) {
        const sortedTasks = [...tasks];
        
        switch (this.currentSort) {
            case 'difficulty':
                const difficultyOrder = { 'hard': 0, 'medium': 1, 'easy': 2 };
                return sortedTasks.sort((a, b) => difficultyOrder[a.difficulty] - difficultyOrder[b.difficulty]);
            case 'category':
                return sortedTasks.sort((a, b) => a.category.localeCompare(b.category));
            case 'alphabetical':
                return sortedTasks.sort((a, b) => a.text.localeCompare(b.text));
            case 'date':
            default:
                return sortedTasks.sort((a, b) => new Date(a.date) - new Date(b.date));
        }
    }

    createTaskHTML(task) {
        const difficultyIcons = {
            easy: '🟢',
            medium: '🟡',
            hard: '🔴'
        };

        const categoryIcons = {
            personal: '👤',
            work: '💼',
            study: '📚',
            health: '🏃',
            shopping: '🛒',
            other: '📝'
        };

        const isOverdue = new Date(task.date) < new Date() && !task.completed;
        const formattedDate = this.formatDisplayDate(task.date);

        return `
            <div class="task-item ${task.difficulty} ${task.completed ? 'completed' : ''} ${isOverdue ? 'overdue' : ''} slide-in" data-task-id="${task.id}">
                <div class="task-checkbox ${task.completed ? 'completed' : ''}">
                    ${task.completed ? '<i class="fas fa-check"></i>' : ''}
                </div>
                <div class="task-content">
                    <div class="task-text">${task.text}</div>
                    <div class="task-meta">
                        <span>${difficultyIcons[task.difficulty]} ${this.getDifficultyLabel(task.difficulty)}</span>
                        <span>${categoryIcons[task.category]} ${this.getCategoryLabel(task.category)}</span>
                        <span><i class="fas fa-calendar"></i> ${formattedDate}</span>
                        ${isOverdue ? '<span style="color: #f44336;"><i class="fas fa-exclamation-triangle"></i> Atrasada</span>' : ''}
                    </div>
                </div>
                <div class="task-actions">
                    <button class="btn-edit" title="Editar">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-delete" title="Excluir">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }

    setFilter(filter) {
        this.currentFilter = filter;
        
        this.filterTabs.forEach(tab => {
            tab.classList.toggle('active', tab.dataset.filter === filter);
        });
        
        this.displayTasks();
    }

    setSortBy(sortBy) {
        this.currentSort = sortBy;
        this.displayTasks();
    }

    showEmptyState() {
        this.emptyState.style.display = 'block';
        this.tasksList.style.display = 'none';
    }

    hideEmptyState() {
        this.emptyState.style.display = 'none';
        this.tasksList.style.display = 'flex';
    }

    updateStatistics() {
        const total = this.tasks.length;
        const completed = this.tasks.filter(task => task.completed).length;
        const pending = total - completed;
        const progress = total > 0 ? Math.round((completed / total) * 100) : 0;

        this.totalTasksEl.textContent = total;
        this.completedTasksEl.textContent = completed;
        this.pendingTasksEl.textContent = pending;
        this.progressPercentageEl.textContent = `${progress}%`;

        if (document.getElementById('footerTotalTasks')) {
            this.updateFooterStats();
        }
    }

    showCalendar() {
        this.generateCalendar();
        this.showModal('calendar');
    }

    generateCalendar() {
        const year = this.currentDate.getFullYear();
        const month = this.currentDate.getMonth();
        
        const monthNames = [
            'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
        ];
        document.getElementById('calendarTitle').textContent = `${monthNames[month]} ${year}`;
        
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const startDate = new Date(firstDay);
        startDate.setDate(startDate.getDate() - firstDay.getDay());
        
        const calendarGrid = document.getElementById('calendarGrid');
        calendarGrid.innerHTML = '';
        
        const dayHeaders = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
        dayHeaders.forEach(day => {
            const header = document.createElement('div');
            header.className = 'calendar-header-day';
            header.textContent = day;
            header.style.cssText = `
                background: #667eea;
                color: white;
                padding: 0.5rem;
                text-align: center;
                font-weight: 600;
                font-size: 0.8rem;
            `;
            calendarGrid.appendChild(header);
        });
        
        const today = new Date();
        const todayStr = this.formatDate(today);
        
        for (let i = 0; i < 42; i++) {
            const date = new Date(startDate);
            date.setDate(startDate.getDate() + i);
            
            const dateStr = this.formatDate(date);
            const isCurrentMonth = date.getMonth() === month;
            const isToday = dateStr === todayStr;
            const tasksForDate = this.tasks.filter(task => task.date === dateStr);
            const hasOverdue = tasksForDate.some(task => !task.completed && new Date(task.date) < today);
            
            const dayElement = document.createElement('div');
            dayElement.className = 'calendar-day';
            if (!isCurrentMonth) dayElement.classList.add('other-month');
            if (isToday) dayElement.classList.add('today');
            if (tasksForDate.length > 0) dayElement.classList.add('has-tasks');
            if (hasOverdue) dayElement.classList.add('overdue');
            
            dayElement.innerHTML = `
                <div>${date.getDate()}</div>
                ${tasksForDate.length > 0 ? `<div style="font-size: 0.7rem; color: #666;">${tasksForDate.length} tarefa(s)</div>` : ''}
            `;
            
            dayElement.addEventListener('click', () => this.selectCalendarDate(dateStr, tasksForDate));
            calendarGrid.appendChild(dayElement);
        }
    }

    selectCalendarDate(dateStr, tasks) {
        this.selectedDate = dateStr;
        const formattedDate = this.formatDisplayDate(dateStr);
        
        document.getElementById('selectedDateTitle').textContent = `Tarefas para ${formattedDate}`;
        
        const selectedDateTasks = document.getElementById('selectedDateTasks');
        if (tasks.length === 0) {
            selectedDateTasks.innerHTML = '<p style="color: #666; text-align: center;">Nenhuma tarefa para esta data</p>';
        } else {
            selectedDateTasks.innerHTML = tasks.map(task => `
                <div class="task-item ${task.difficulty} ${task.completed ? 'completed' : ''}" style="margin-bottom: 0.5rem;" data-task-id="${task.id}">
                    <div class="task-checkbox ${task.completed ? 'completed' : ''}" onclick="taskManager.toggleTask('${task.id}', true)">
                        ${task.completed ? '<i class="fas fa-check"></i>' : ''}
                    </div>
                    <div class="task-content">
                        <div class="task-text">${task.text}</div>
                        <div class="task-meta">
                            <span>${this.getDifficultyLabel(task.difficulty)}</span>
                            <span>${this.getCategoryLabel(task.category)}</span>
                        </div>
                    </div>
                    <div class="task-actions">
                        <button class="btn-edit" title="Editar" onclick="taskManager.editTask('${task.id}')">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn-delete" title="Excluir" onclick="taskManager.deleteTask('${task.id}', true)">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </div>
            `).join('');
        }
    }

    changeMonth(delta) {
        this.currentDate.setMonth(this.currentDate.getMonth() + delta);
        this.generateCalendar();
    }

    showModal(type) {
        const modal = type === 'help' ? this.helpModal : 
                      type === 'calendar' ? this.calendarModal : 
                      this.profileModal;
        modal.classList.add('show');
        document.body.style.overflow = 'hidden';
        
        if (type === 'calendar') {
            this.generateCalendar();
        } else if (type === 'profile') {
            this.loadProfileData();
            this.animateProfileStats();
        }
    }

    hideModal(type) {
        const modal = type === 'help' ? this.helpModal : 
                      type === 'calendar' ? this.calendarModal : 
                      this.profileModal;
        modal.classList.remove('show');
        document.body.style.overflow = 'auto';
    }
    initializeProfile() {
        document.querySelectorAll('.profile-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                const tabType = tab.dataset.tab;
                this.switchProfileTab(tabType);
            });
        });

        document.querySelector('.btn-save-profile').addEventListener('click', () => {
            this.saveProfileInfo();
        });
    }

    loadProfileData() {
        const userData = JSON.parse(localStorage.getItem('ltpUser') || '{}');
        const profileData = userData.profile || {};

        document.getElementById('profileName').textContent = userData.name || 'Usuário';
        document.getElementById('profileEmail').textContent = userData.email || 'usuario@email.com';
        document.getElementById('editName').value = userData.name || '';
        document.getElementById('editEmail').value = userData.email || '';

        const avatarEl = document.getElementById('profileAvatar');
        if (avatarEl) {
            avatarEl.src = this.getDefaultAvatarSrc();
        }

        const memberSince = new Date(userData.createdAt || Date.now());
        document.getElementById('memberSince').textContent = 
            `Membro desde ${memberSince.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })}`;
        this.updateAchievements();
    }

    getDefaultAvatarSrc() {
        const bg = '#667eea';
        const svg = encodeURIComponent(`
            <svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>
                <circle cx='50' cy='50' r='50' fill='${bg}'/>
                <text x='50' y='58' text-anchor='middle' dominant-baseline='middle' font-size='30' fill='white'>👤</text>
            </svg>
        `);
        return `data:image/svg+xml,${svg}`;
    }

    saveProfileData(data) {
        const userData = JSON.parse(localStorage.getItem('ltpUser') || '{}');
        if (!userData.profile) userData.profile = {};
    const cleaned = { ...userData.profile, ...data };
    delete cleaned.avatar;
    delete cleaned.avatarPreset;
    userData.profile = cleaned;
        localStorage.setItem('ltpUser', JSON.stringify(userData));
    }

    async saveProfileInfo() {
        const profileData = {}; 
        const name = document.getElementById('editName').value;
        const email = document.getElementById('editEmail').value;

        const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        if (!emailOk) {
            this.showNotification('E-mail inválido. Verifique e tente novamente.', 'error');
            return;
        }

        document.getElementById('profileName').textContent = name;
        document.getElementById('profileEmail').textContent = email;
        this.welcomeMessage.textContent = `Olá, ${name}!`;

        const session = this.getSession();
    try {
            if (session?.user?.id) {
        const resp = await apiRequest('updateUser', 'PUT', { name, email }, { id: session.user.id });
                if (resp && !resp.error && resp.user) {
                    session.user.name = resp.user.name;
                    session.user.email = resp.user.email;
                    localStorage.setItem('ltpSession', JSON.stringify(session));
        } else if (resp && resp.error) {
            this.showNotification(resp.error, 'error');
            return;
                }
            }
        } catch (_) {
        }

        const userData = JSON.parse(localStorage.getItem('ltpUser') || '{}');
        userData.name = name;
        userData.email = email;
        this.saveProfileData(profileData);
        localStorage.setItem('ltpUser', JSON.stringify(userData));

        this.showNotification('Perfil atualizado com sucesso! 🎉', 'success');
        this.createConfettiEffect();
    }

    createConfettiEffect() {
        const colors = ['#667eea', '#764ba2', '#ff7e5f', '#feb47b', '#56ab2f', '#a8e6cf'];
        const confettiContainer = document.createElement('div');
        confettiContainer.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
            z-index: 9999;
        `;
        document.body.appendChild(confettiContainer);

        for (let i = 0; i < 50; i++) {
            setTimeout(() => {
                const confetti = document.createElement('div');
                confetti.style.cssText = `
                    position: absolute;
                    width: 10px;
                    height: 10px;
                    background: ${colors[Math.floor(Math.random() * colors.length)]};
                    left: ${Math.random() * 100}%;
                    top: -10px;
                    transform: rotate(${Math.random() * 360}deg);
                    border-radius: ${Math.random() > 0.5 ? '50%' : '0'};
                    animation: confettiFall ${2 + Math.random() * 3}s linear forwards;
                `;
                confettiContainer.appendChild(confetti);
            }, i * 50);
        }

        setTimeout(() => {
            document.body.removeChild(confettiContainer);
        }, 5000);
    }

    switchProfileTab(tabType) {
        document.querySelectorAll('.profile-tab').forEach(tab => {
            tab.classList.toggle('active', tab.dataset.tab === tabType);
        });

        document.querySelectorAll('.tab-pane').forEach(pane => {
            pane.classList.remove('active');
        });
        document.getElementById(tabType + 'Tab').classList.add('active');
    }

    animateProfileStats() {
        const stats = this.calculateProfileStats();
        
        this.animateStatCircle(document.querySelectorAll('.stat-circle')[0], stats.productivity);
        document.querySelector('.stat-number').textContent = `${stats.productivity}%`;

        this.animateStatCircle(document.querySelectorAll('.stat-circle')[1], (stats.streakDays / 30) * 100);
        document.getElementById('streakDays').textContent = stats.streakDays;

        this.animateStatCircle(document.querySelectorAll('.stat-circle')[2], Math.min((stats.totalCompleted / 50) * 100, 100));
        document.getElementById('totalCompleted').textContent = stats.totalCompleted;
    }

    animateStatCircle(circle, percentage) {
        if (circle) {
            circle.dataset.percentage = percentage;
        }
    }

    calculateProfileStats() {
        const completedTasks = this.tasks.filter(task => task.completed).length;
        const totalTasks = this.tasks.length;
        const productivity = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
    const todayStr = this.formatDate(new Date());
    const todayCompleted = this.tasks.filter(t => t.completed && t.date === todayStr).length;

        const today = new Date();
        let streakDays = 0;
        for (let i = 0; i < 30; i++) {
            const date = new Date(today);
            date.setDate(date.getDate() - i);
            const dateStr = this.formatDate(date);
            const dayTasks = this.tasks.filter(task => task.date === dateStr);
            const dayCompleted = dayTasks.filter(task => task.completed).length;
            
            if (dayCompleted > 0) {
                streakDays++;
            } else if (i > 0) {
                break;
            }
        }

        return {
            productivity,
            streakDays,
            totalCompleted: completedTasks,
            todayCompleted
        };
    }

    updateAchievements() {
        const state = this.getAchievementsState();
        document.querySelectorAll('.achievement-card').forEach(card => {
            const key = card.getAttribute('data-achievement');
            const unlocked = !!state[key];
            card.classList.toggle('unlocked', unlocked);
            card.classList.toggle('locked', !unlocked);
        });
    }

    getAchievementsState() {
        const raw = localStorage.getItem(this.achievementsKey);
        const defaults = {
            first_task: false,
            productive_10: false,
            streak_7: false,
            master_100: false,
            organizer_all: false,
            punctual_20: false,
        };
        if (!raw) return defaults;
        try { return { ...defaults, ...JSON.parse(raw) }; } catch { return defaults; }
    }

    setAchievementsState(newState) {
        localStorage.setItem(this.achievementsKey, JSON.stringify(newState));
    }

    syncAchievementsFromProgress(showToasts) {
        const stats = this.calculateProfileStats();
        const state = this.getAchievementsState();

        const conditions = {
            first_task: stats.totalCompleted >= 1,
            productive_10: stats.totalCompleted >= 10,
            streak_7: stats.streakDays >= 7,
            master_100: stats.totalCompleted >= 100,
            organizer_all: this.hasUsedAllCategories(),
            punctual_20: this.getOnTimeTasksCount() >= 20,
        };

        const newlyUnlocked = [];
        Object.keys(conditions).forEach(key => {
            if (conditions[key] && !state[key]) {
                state[key] = true;
                newlyUnlocked.push(key);
            }
        });

        if (newlyUnlocked.length > 0) {
            this.setAchievementsState(state);
            this.updateAchievements();
            if (showToasts) this.toastAchievements(newlyUnlocked);
        } else {
            // Still ensure UI reflects current state
            this.updateAchievements();
        }
    }

    toastAchievements(keys) {
        const titles = {
            first_task: 'Conquista desbloqueada: Primeira Tarefa 🏆',
            productive_10: 'Conquista desbloqueada: Produtivo ⚡',
            streak_7: 'Conquista desbloqueada: Em Chamas 🔥',
            master_100: 'Conquista desbloqueada: Mestre das Tarefas 💎',
            organizer_all: 'Conquista desbloqueada: Organizador Supremo 🌟',
            punctual_20: 'Conquista desbloqueada: Pontual ⏰',
        };
        keys.forEach(k => {
            this.showNotification(titles[k] || 'Conquista desbloqueada!', 'success');
        });
        // Add a short confetti for the first unlocked in the batch
        this.createConfettiEffect();
    }

    hasUsedAllCategories() {
        const categories = ['personal', 'work', 'study', 'health', 'shopping', 'other'];
        const usedCategories = new Set(this.tasks.map(task => task.category));
        return categories.every(cat => usedCategories.has(cat));
    }

    getOnTimeTasksCount() {
        return this.tasks.filter(task => {
            if (!task.completed) return false;
            return new Date(task.date) >= new Date(task.date);
        }).length;
    }

    initializeFooter() {
        const scrollToTop = document.getElementById('scrollToTop');
        if (scrollToTop) {
            scrollToTop.addEventListener('click', () => {
                window.scrollTo({
                    top: 0,
                    behavior: 'smooth'
                });
            });
        }

        this.updateFooterStats();

        document.querySelectorAll('.social-link').forEach(link => {
            link.addEventListener('mouseenter', (e) => {
                const tooltip = e.target.closest('.social-link').dataset.tooltip;
                if (tooltip) {
                    this.showTooltip(e.target, tooltip);
                }
            });
        });

        document.querySelectorAll('.tech-badge').forEach(badge => {
            badge.addEventListener('mouseenter', () => {
                badge.style.transform = 'translateY(-3px) scale(1.05)';
            });
            badge.addEventListener('mouseleave', () => {
                badge.style.transform = 'translateY(0) scale(1)';
            });
        });
    }

    updateFooterStats() {
        const stats = this.calculateProfileStats();
        
        const footerTotalTasks = document.getElementById('footerTotalTasks');
        const footerCompletedTasks = document.getElementById('footerCompletedTasks');
        const footerProductivity = document.getElementById('footerProductivity');
        const progressText = document.getElementById('progressText');
        const progressCircle = document.getElementById('progressCircle');

        if (footerTotalTasks) {
            this.animateNumber(footerTotalTasks, this.tasks.length);
        }
        
        if (footerCompletedTasks) {
            this.animateNumber(footerCompletedTasks, stats.totalCompleted);
        }
        
        if (footerProductivity) {
            this.animateNumber(footerProductivity, stats.productivity, '%');
        }

        if (progressText) {
            progressText.textContent = `${stats.productivity}%`;
        }

        if (progressCircle) {
            const circumference = 2 * Math.PI * 35;
            const offset = circumference - (stats.productivity / 100) * circumference;
            progressCircle.style.strokeDashoffset = offset;
        }
    }


    animateNumber(element, targetValue, suffix = '') {
        const startValue = 0;
        const duration = 2000;
        const startTime = performance.now();

        const updateNumber = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            const easeOutQuart = 1 - Math.pow(1 - progress, 4);
            const currentValue = Math.floor(startValue + (targetValue - startValue) * easeOutQuart);
            
            element.textContent = currentValue + suffix;
            
            if (progress < 1) {
                requestAnimationFrame(updateNumber);
            }
        };
        
        requestAnimationFrame(updateNumber);
    }

    showTooltip(element, text) {
        const existingTooltip = document.querySelector('.custom-tooltip');
        if (existingTooltip) {
            existingTooltip.remove();
        }

        const tooltip = document.createElement('div');
        tooltip.className = 'custom-tooltip';
        tooltip.textContent = text;
        tooltip.style.cssText = `
            position: absolute;
            background: rgba(0, 0, 0, 0.8);
            color: white;
            padding: 0.5rem 1rem;
            border-radius: 8px;
            font-size: 0.9rem;
            z-index: 10000;
            pointer-events: none;
            transform: translateX(-50%);
            white-space: nowrap;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.2);
        `;

        document.body.appendChild(tooltip);

        const rect = element.getBoundingClientRect();
        tooltip.style.left = rect.left + rect.width / 2 + 'px';
        tooltip.style.top = rect.top - tooltip.offsetHeight - 10 + 'px';

        setTimeout(() => {
            if (tooltip.parentNode) {
                tooltip.remove();
            }
        }, 2000);
    }

    checkUserAuth() {
        const userData = localStorage.getItem('ltpUser');
        if (!userData) {
            window.location.href = 'index.php';
            return;
        }
        
        const user = JSON.parse(userData);
        
        if (!user.profile) {
            user.profile = {};
            localStorage.setItem('ltpUser', JSON.stringify(user));
        }
        
        if (!user.createdAt) {
            user.createdAt = Date.now();
            localStorage.setItem('ltpUser', JSON.stringify(user));
        }
        
        this.welcomeMessage.textContent = `Olá, ${user.name}!`;
    }

    toggleUserMenu() {
        this.userDropdown.classList.toggle('show');
    }

    logout() {
        if (confirm('Deseja realmente sair?')) {
            localStorage.removeItem('ltpUser');
            localStorage.removeItem('ltpSession');
            window.location.href = 'index.php';
        }
    }

    getSession() {
        const s = localStorage.getItem('ltpSession');
        if (!s) return null; try { return JSON.parse(s); } catch { return null; }
    }

    async fetchLookups() {
        const data = await apiRequest('listLookups', 'GET');
        if (!data.error) this.lookup = data;
    }

    async fetchTasks() {
        const userId = this.session?.user?.id; if (!userId) return;
        const data = await apiRequest('listTasks', 'GET', null, { user_id: userId });
        if (data && !data.error) {
            this.tasks = data.tasks.map(t => ({
                id: t.id,
                text: t.description,
                due_date: t.due_date || null,
                date: t.due_date || null,
                difficulty: this.inferDifficulty(t.priority_name),
                category: this.inferCategory(t.type_name),
                completed: (t.status_name || '').toLowerCase().includes('conclu'),
                status_id: t.status_id,
                createdAt: t.created_at
            }));
        }
    }

    inferDifficulty(priorityName) {
        if (!priorityName) return 'easy';
        const p = priorityName.toLowerCase();
        if (p.startsWith('alta')) return 'hard';
        if (p.startsWith('méd') || p.startsWith('med')) return 'medium';
        return 'easy';
    }
    inferCategory(typeName) {
        if (!typeName) return 'other';
        const map = { 'pessoal':'personal','trabalho':'work','estudos':'study','saúde':'health','compras':'shopping','outros':'other' };
        return map[typeName.toLowerCase()] || 'other';
    }

    formatDate(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    formatDisplayDate(dateStr) {
        const date = new Date(dateStr + 'T00:00:00');
        return date.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    }

    setCurrentDate() {
        const now = new Date();
        const options = { 
            weekday: 'long', 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric' 
        };
        document.getElementById('currentDate').textContent = now.toLocaleDateString('pt-BR', options);
    }

    getDifficultyLabel(difficulty) {
        const labels = {
            easy: 'Fácil',
            medium: 'Médio',
            hard: 'Difícil'
        };
        return labels[difficulty] || difficulty;
    }

    getCategoryLabel(category) {
        const labels = {
            personal: 'Pessoal',
            work: 'Trabalho',
            study: 'Estudos',
            health: 'Saúde',
            shopping: 'Compras',
            other: 'Outros'
        };
        return labels[category] || category;
    }

    showNotification(message, type = 'info') {
        const existing = document.querySelector('.notification');
        if (existing) existing.remove();
        
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        
        const icons = {
            success: 'fa-check-circle',
            error: 'fa-exclamation-circle',
            info: 'fa-info-circle'
        };
        
        notification.innerHTML = `
            <i class="fas ${icons[type] || icons.info}"></i>
            ${message}
        `;
        
        document.body.appendChild(notification);
        
      
        setTimeout(() => {
            if (notification.parentNode) {
                notification.remove();
            }
        }, 3000);
    }
}


const notificationStyles = document.createElement('style');
notificationStyles.textContent = `
    .notification {
        position: fixed;
        top: 100px;
        right: 20px;
        padding: 1rem 1.5rem;
        border-radius: 12px;
        color: white;
        font-weight: 500;
        display: flex;
        align-items: center;
        gap: 0.5rem;
        z-index: 1001;
        animation: slideInRight 0.3s ease;
        max-width: 300px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
    }
    
    .notification.success {
        background: linear-gradient(135deg, #4CAF50, #45a049);
    }
    
    .notification.error {
        background: linear-gradient(135deg, #f44336, #d32f2f);
    }
    
    .notification.info {
        background: linear-gradient(135deg, #2196F3, #1976D2);
    }
    
    @keyframes slideInRight {
        from {
            opacity: 0;
            transform: translateX(100px);
        }
        to {
            opacity: 1;
            transform: translateX(0);
        }
    }
`;
document.head.appendChild(notificationStyles);


let taskManager;
document.addEventListener('DOMContentLoaded', () => {
    taskManager = new TaskManager();
});


