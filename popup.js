"use strict";

class StandupExtension {
    constructor() {
        this.jiraConfig = null;
        this.tickets = [];
        this.selectedTicketKey = null;
        this.additionalTickets = []; // Store additional tickets
        this.selectedAdditionalTicketKey = null; // Track selected additional ticket
        this.eventListeners = new Map(); // Track event listeners for cleanup
        this.cachedElements = {}; // Cache frequently used elements
        this.init();
    }

    // Generic helper to show a loading state on a button
    setButtonLoading(btn, loadingText = 'Working...') {
        if (!btn || btn.dataset.loading === 'true') return;
        btn.dataset.originalText = btn.textContent;
        btn.textContent = loadingText;
        btn.disabled = true;
        btn.classList.add('loading');
        btn.dataset.loading = 'true';
    }

    // Restore previous button state
    restoreButtonState(btn) {
        if (!btn || btn.dataset.loading !== 'true') return;
        btn.textContent = btn.dataset.originalText || btn.textContent;
        btn.disabled = false;
        btn.classList.remove('loading');
        delete btn.dataset.loading;
        delete btn.dataset.originalText;
    }

    // Cache frequently used DOM elements
    cacheElements() {
        this.cachedElements = {
            loadingDiv: document.getElementById('loadingDiv'),
            errorDiv: document.getElementById('errorDiv'),
            configureDiv: document.getElementById('configureDiv'),
            mainContent: document.getElementById('mainContent'),
            errorMessage: document.getElementById('errorMessage'),
            ticketTabs: document.getElementById('ticketTabs'),
            selectedTicketDetails: document.getElementById('selectedTicketDetails'),
            additionalTicketTabs: document.getElementById('additionalTicketTabs'),
            selectedAdditionalTicket: document.getElementById('selectedAdditionalTicket'),
            freeformTickets: document.getElementById('freeformTickets'),
            historyModal: document.getElementById('historyModal'),
            historyContent: document.getElementById('historyContent'),
            settingsBtn: document.getElementById('settingsBtn'),
            retryBtn: document.getElementById('retryBtn'),
            addTicketBtn: document.getElementById('addTicketBtn'),
            addAdditionalTicketBtn: document.getElementById('addAdditionalTicketBtn'),
            viewHistoryBtn: document.getElementById('viewHistoryBtn'),
            closeHistoryBtn: document.getElementById('closeHistoryBtn'),
            clearHistoryBtn: document.getElementById('clearHistoryBtn')
        };
    }

    // Utility method for input sanitization
    sanitizeHTML(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    // Utility method for escaping HTML attributes
    escapeAttribute(str) {
        if (!str) return '';
        return str.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // Helper method to add tracked event listeners
    addTrackedEventListener(element, event, handler, options = {}) {
        if (!element) return;

        element.addEventListener(event, handler, options);

        // Store for cleanup
        const key = `${element.tagName || 'unknown'}_${event}_${Date.now()}`;
        this.eventListeners.set(key, { element, event, handler, options });
    }

    // Clean up all tracked event listeners
    cleanupEventListeners() {
        for (const [key, { element, event, handler, options }] of this.eventListeners) {
            if (element && element.removeEventListener) {
                element.removeEventListener(event, handler, options);
            }
        }
        this.eventListeners.clear();
    }

    async init() {
        this.cacheElements();
        await this.loadConfiguration();
        this.bindEvents();
        await this.loadAdditionalTickets();
        await this.loadTickets();
    }

    async loadAdditionalTickets() {
        try {
            const result = await chrome.storage.local.get(['additionalTickets']);
            this.additionalTickets = result.additionalTickets || [];
            this.renderAdditionalTicketTabs();

            if (this.additionalTickets.length > 0) {
                this.selectAdditionalTicket(this.additionalTickets[0].key);
            }
        } catch (error) {
            console.error('Error loading additional tickets:', error);
            this.additionalTickets = [];
        }
    }

    async saveAdditionalTickets() {
        try {
            await chrome.storage.local.set({ additionalTickets: this.additionalTickets });
        } catch (error) {
            console.error('Error saving additional tickets:', error);
        }
    }

    async loadConfiguration() {
        try {
            const result = await chrome.storage.sync.get(['jiraConfig']);
            this.jiraConfig = result.jiraConfig;

            if (!this.jiraConfig || !this.jiraConfig.domain || !this.jiraConfig.apiToken || !this.jiraConfig.email) {
                this.showConfigureView();
                return;
            }
        } catch (error) {
            console.error('Error loading configuration:', error);
            this.showError('Failed to load configuration');
        }
    }

    bindEvents() {
        // Tab navigation
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.switchTab(e.target.dataset.tab);
            });
        });

        // Settings button
        if (this.cachedElements.settingsBtn) {
            this.addTrackedEventListener(this.cachedElements.settingsBtn, 'click', () => {
                chrome.runtime.openOptionsPage();
            });
        }


        // Configure button
        document.getElementById('openSettingsBtn')?.addEventListener('click', () => {
            chrome.runtime.openOptionsPage();
        });

        // Retry button
        document.getElementById('retryBtn').addEventListener('click', async () => {
            await this.loadConfiguration();
            await this.loadTickets();
        });

        // Add additional ticket button
        if (this.cachedElements.addAdditionalTicketBtn) {
            this.addTrackedEventListener(this.cachedElements.addAdditionalTicketBtn, 'click', () => {
                this.addAdditionalTicket();
            });
        }

        // View history button
        document.getElementById('viewHistoryBtn').addEventListener('click', () => {
            this.showHistory();
        });

        // Close history modal
        document.getElementById('closeHistoryBtn').addEventListener('click', () => {
            this.hideHistory();
        });

        // Clear history button
        const clearBtn = document.getElementById('clearHistoryBtn');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => this.clearHistory());
        }

        // Close modal when clicking outside
        document.getElementById('historyModal').addEventListener('click', (e) => {
            if (e.target.id === 'historyModal') {
                this.hideHistory();
            }
        });
    }

    switchTab(tabName) {
        // Update tab buttons
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.remove('active');
        });

        const activeTabBtn = document.querySelector(`[data-tab="${tabName}"]`);
        if (activeTabBtn) {
            activeTabBtn.classList.add('active');
        }

        // Update tab content
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
        });

        const activeTabContent = document.getElementById(tabName);
        if (activeTabContent) {
            activeTabContent.classList.add('active');
        }
    }

    showLoading() {
        const elements = this.cachedElements;
        if (elements.loadingDiv) elements.loadingDiv.classList.remove('hidden');
        if (elements.errorDiv) elements.errorDiv.classList.add('hidden');
        if (elements.configureDiv) elements.configureDiv.classList.add('hidden');
        if (elements.mainContent) elements.mainContent.classList.add('hidden');
    }

    showError(message) {
        const elements = this.cachedElements;
        if (elements.errorMessage) elements.errorMessage.textContent = message;
        if (elements.errorDiv) elements.errorDiv.classList.remove('hidden');
        if (elements.loadingDiv) elements.loadingDiv.classList.add('hidden');
        if (elements.configureDiv) elements.configureDiv.classList.add('hidden');
        if (elements.mainContent) elements.mainContent.classList.add('hidden');
    }

    showConfigureView() {
        const elements = this.cachedElements;
        if (elements.configureDiv) elements.configureDiv.classList.remove('hidden');
        if (elements.loadingDiv) elements.loadingDiv.classList.add('hidden');
        if (elements.errorDiv) elements.errorDiv.classList.add('hidden');
        if (elements.mainContent) elements.mainContent.classList.add('hidden');
    }

    showMainContent() {
        const elements = this.cachedElements;
        if (elements.mainContent) elements.mainContent.classList.remove('hidden');
        if (elements.loadingDiv) elements.loadingDiv.classList.add('hidden');
        if (elements.errorDiv) elements.errorDiv.classList.add('hidden');
        if (elements.configureDiv) elements.configureDiv.classList.add('hidden');
    }

    async loadTickets() {
        if (!this.jiraConfig) {
            this.showConfigureView();
            return;
        }

        this.showLoading();

        // Disable interactive buttons during load
        const addBtn = document.getElementById('addTicketBtn');
        const historyBtn = document.getElementById('viewHistoryBtn');
        const originalDisabled = [addBtn?.disabled, historyBtn?.disabled];
        if (addBtn) addBtn.disabled = true;
        if (historyBtn) historyBtn.disabled = true;

        try {
            // Use the new /search/jql endpoint and updated body format
            const response = await this.makeJiraRequest('/rest/api/3/search/jql', {
                method: 'POST',
                body: JSON.stringify({
                    jql: `assignee = currentUser() AND status NOT IN ("Ready to release",Released,Closed) AND Sprint in openSprints() AND resolution = Unresolved order by priority DESC,updated DESC`,
                    fields: ['summary', 'status', 'assignee', 'updated', 'duedate'],
                    maxResults: 50
                })
            });
            let data = {};
            try {
                data = await response.json();
            } catch (jsonErr) {
                console.warn('Failed to parse JSON response from Jira', jsonErr);
            }

            if (!response.ok) {
                const errorMessage = Array.isArray(data.errorMessages) && data.errorMessages.length > 0
                    ? data.errorMessages[0]
                    : data.message || `HTTP ${response.status}: ${response.statusText}`;
                throw new Error(errorMessage);
            }

            this.tickets = data.issues || [];
            this.renderTickets();
            this.showMainContent();
        } catch (error) {
            console.error('Error loading tickets:', error);
            let errorMessage = 'Failed to load tickets';

            if (error.name === 'TypeError' && error.message.includes('fetch')) {
                errorMessage = 'Network error. Please check your internet connection.';
            } else if (error.message.includes('401')) {
                errorMessage = 'Authentication failed. Please check your API token in settings.';
            } else if (error.message.includes('403')) {
                errorMessage = 'Access denied. Please check your Jira permissions.';
            } else if (error.message) {
                errorMessage = `Failed to load tickets: ${error.message}`;
            }

            this.showError(errorMessage);
        } finally {
            // Restore buttons
            if (addBtn) addBtn.disabled = originalDisabled[0] || false;
            if (historyBtn) historyBtn.disabled = originalDisabled[1] || false;
        }
    }

    renderTickets() {
        this.renderTicketTabs();
        if (this.tickets.length > 0) {
            // Select the first ticket by default
            this.selectTicket(this.tickets[0].key);
        } else {
            this.showNoTicketsSelected();
        }
    }

    renderTicketTabs() {
        const ticketTabs = this.cachedElements.ticketTabs;
        if (!ticketTabs) return;

        // Clean up existing event listeners before clearing content
        const existingTabs = ticketTabs.querySelectorAll('.ticket-tab');
        existingTabs.forEach(tab => {
            // Remove any existing click listeners
            const newTab = tab.cloneNode(true);
            if (tab.parentNode) {
                tab.parentNode.replaceChild(newTab, tab);
            }
        });

        ticketTabs.innerHTML = '';

        if (this.tickets.length === 0) {
            ticketTabs.innerHTML = '<div class="no-tickets">No assigned tickets found.</div>';
            return;
        }

        this.tickets.forEach(ticket => {
            const tab = this.createTicketTab(ticket);
            ticketTabs.appendChild(tab);
        });
    }

    createTicketTab(ticket) {
        const tab = document.createElement('div');
        tab.className = 'ticket-tab';
        tab.dataset.ticketKey = ticket.key;

        const statusClass = this.getStatusClass(ticket.fields.status.name);

        // Sanitize content before adding to DOM
        const sanitizedKey = this.sanitizeHTML(ticket.key);
        const sanitizedStatusName = this.sanitizeHTML(ticket.fields.status.name);

        tab.innerHTML = `
            <div class="ticket-key">${sanitizedKey}</div>
            <div class="ticket-status ${statusClass}">${sanitizedStatusName}</div>
        `;

        // Use tracked event listener
        const clickHandler = () => this.selectTicket(ticket.key);
        this.addTrackedEventListener(tab, 'click', clickHandler);

        return tab;
    }

    selectTicket(ticketKey) {
        // Update tab selection
        document.querySelectorAll('.ticket-tab').forEach(tab => {
            tab.classList.remove('active');
        });

        const ticketTab = document.querySelector(`[data-ticket-key="${ticketKey}"]`);
        if (ticketTab) {
            ticketTab.classList.add('active');
        }

        // Show ticket details
        this.selectedTicketKey = ticketKey;
        this.renderTicketDetails(ticketKey);
    }

    renderTicketDetails(ticketKey) {
        const ticket = this.tickets.find(t => t.key === ticketKey);
        if (!ticket) return;

        const detailsContainer = this.cachedElements.selectedTicketDetails;
        if (!detailsContainer) return;

        const statusClass = this.getStatusClass(ticket.fields.status.name);
        const ticketUrl = `https://${this.escapeAttribute(this.jiraConfig.domain)}.atlassian.net/browse/${this.escapeAttribute(ticket.key)}`;

        // Sanitize all user-facing content
        const sanitizedSummary = this.sanitizeHTML(ticket.fields.summary);
        const sanitizedKey = this.sanitizeHTML(ticket.key);
        const sanitizedStatusName = this.sanitizeHTML(ticket.fields.status.name);
        const sanitizedDueDate = ticket.fields.duedate ? this.escapeAttribute(ticket.fields.duedate) : '';

        detailsContainer.innerHTML = `
            <div class="ticket-detail-card">
                <div class="ticket-detail-header">
                    <h3>${sanitizedSummary}</h3>
                    <a href="${ticketUrl}" target="_blank" class="ticket-link">${sanitizedKey}</a>
                    <div class="ticket-detail-status ${statusClass}">${sanitizedStatusName}</div>
                </div>
                <div class="ticket-form">
                    <div class="form-group">
                        <label>Yesterday</label>
                        <textarea placeholder="What did you work on yesterday?" class="yesterday-input" data-field="yesterday"></textarea>
                    </div>
                    <div class="form-group">
                        <label>Today</label>
                        <textarea placeholder="What will you work on today?" class="today-input" data-field="today"></textarea>
                    </div>
                    <div class="form-group">
                        <label>Blockers</label>
                        <textarea placeholder="Any blockers or issues?" class="blockers-input" data-field="blockers"></textarea>
                    </div>
                    <div class="form-group">
                        <label>Completion Date</label>
                        <input type="date" class="completion-date-input" data-field="completionDate" value="${sanitizedDueDate}">
                    </div>
                    <div class="form-actions">
                        <button class="btn btn-primary submit-ticket-btn" data-ticket-key="${this.escapeAttribute(ticket.key)}">Submit Update</button>
                    </div>
                </div>
            </div>
        `;

        // Add event listener for the submit button
        const submitButton = detailsContainer.querySelector('.submit-ticket-btn');
        if (submitButton) {
            const submitHandler = () => {
                this.submitTicketUpdate(ticket.key, detailsContainer.querySelector('.ticket-detail-card'));
            };
            this.addTrackedEventListener(submitButton, 'click', submitHandler);
        }
    }

    showNoTicketsSelected() {
        const detailsContainer = document.getElementById('selectedTicketDetails');
        detailsContainer.innerHTML = `
            <div class="no-ticket-selected">
                <p>Select a ticket to view details and provide updates</p>
            </div>
        `;
    }

    getStatusClass(status) {
        const statusLower = status.toLowerCase();
        if (statusLower.includes('todo') || statusLower.includes('to do') || statusLower.includes('open')) {
            return 'status-todo';
        } else if (statusLower.includes('progress') || statusLower.includes('development')) {
            return 'status-inprogress';
        } else if (statusLower.includes('review') || statusLower.includes('testing')) {
            return 'status-inreview';
        } else if (statusLower.includes('done') || statusLower.includes('closed')) {
            return 'status-done';
        }
        return 'status-todo';
    }

    async addAdditionalTicket() {
        const ticketKey = prompt('Enter ticket number (e.g., PROJ-123):');
        if (!ticketKey || !ticketKey.trim()) {
            return;
        }

        const trimmedKey = ticketKey.trim().toUpperCase();

        // Check if ticket already exists
        if (this.additionalTickets.find(t => t.key === trimmedKey)) {
            alert('This ticket has already been added.');
            return;
        }

        // Add to additional tickets array
        const newTicket = {
            key: trimmedKey,
            yesterday: '',
            today: '',
            blockers: '',
            completionDate: ''
        };

        this.additionalTickets.push(newTicket);
        await this.saveAdditionalTickets();
        this.renderAdditionalTicketTabs();
        this.selectAdditionalTicket(trimmedKey);
    }

    renderAdditionalTicketTabs() {
        const tabsContainer = this.cachedElements.additionalTicketTabs;
        if (!tabsContainer) return;

        // Clear existing tabs
        tabsContainer.innerHTML = '';

        if (this.additionalTickets.length === 0) {
            tabsContainer.innerHTML = '<div class="no-additional-tickets">No information</div>';
            return;
        }

        this.additionalTickets.forEach(ticket => {
            const tab = this.createAdditionalTicketTab(ticket);
            tabsContainer.appendChild(tab);
        });
    }

    createAdditionalTicketTab(ticket) {
        const tab = document.createElement('div');
        tab.className = 'additional-ticket-tab';
        tab.dataset.ticketKey = ticket.key;

        const sanitizedKey = this.sanitizeHTML(ticket.key);
        tab.innerHTML = `<div class="ticket-key">${sanitizedKey}</div>`;

        const clickHandler = () => this.selectAdditionalTicket(ticket.key);
        this.addTrackedEventListener(tab, 'click', clickHandler);

        return tab;
    }

    selectAdditionalTicket(ticketKey) {
        // Update tab selection
        document.querySelectorAll('.additional-ticket-tab').forEach(tab => {
            tab.classList.remove('active');
        });

        const ticketTab = document.querySelector(`.additional-ticket-tab[data-ticket-key="${ticketKey}"]`);
        if (ticketTab) {
            ticketTab.classList.add('active');
        }

        // Show ticket details
        this.selectedAdditionalTicketKey = ticketKey;
        this.renderAdditionalTicketDetails(ticketKey);
    }

    renderAdditionalTicketDetails(ticketKey) {
        const ticket = this.additionalTickets.find(t => t.key === ticketKey);
        if (!ticket) return;

        const detailsContainer = this.cachedElements.selectedAdditionalTicket;
        if (!detailsContainer) return;

        const ticketUrl = this.jiraConfig ?
            `https://${this.escapeAttribute(this.jiraConfig.domain)}.atlassian.net/browse/${this.escapeAttribute(ticket.key)}` :
            '#';

        const sanitizedKey = this.sanitizeHTML(ticket.key);

        detailsContainer.innerHTML = `
            <div class="ticket-detail-card">
                <div class="ticket-detail-header">
                    <a href="${ticketUrl}" target="_blank" class="ticket-link">${sanitizedKey}</a>
                </div>
                <div class="ticket-form">
                    <div class="form-group">
                        <label>Yesterday</label>
                        <textarea placeholder="What did you work on yesterday?" class="yesterday-input">${this.sanitizeHTML(ticket.yesterday)}</textarea>
                    </div>
                    <div class="form-group">
                        <label>Today</label>
                        <textarea placeholder="What will you work on today?" class="today-input">${this.sanitizeHTML(ticket.today)}</textarea>
                    </div>
                    <div class="form-group">
                        <label>Blockers</label>
                        <textarea placeholder="Any blockers or issues?" class="blockers-input">${this.sanitizeHTML(ticket.blockers)}</textarea>
                    </div>
                    <div class="form-group">
                        <label>Completion Date</label>
                        <input type="date" class="completion-date-input" value="${this.escapeAttribute(ticket.completionDate)}">
                    </div>
                    <div class="form-actions">
                        <button class="submit-ticket-btn btn btn-primary">Submit Update</button>
                        <button class="remove-additional-ticket-btn btn btn-secondary">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M3 6h18"/>
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
                                <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/>
                                <line x1="10" y1="11" x2="10" y2="17"/>
                                <line x1="14" y1="11" x2="14" y2="17"/>
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        `;

        const card = detailsContainer.querySelector('.ticket-detail-card');

        card.querySelectorAll('textarea, input[type="date"]').forEach(input => {
            input.addEventListener('input', () => {
                this.updateAdditionalTicketData(ticketKey, card);
            });
        });

        const submitBtn = card.querySelector('.submit-ticket-btn');
        submitBtn.addEventListener('click', () => {
            this.updateAdditionalTicketData(ticketKey, card);
            this.submitTicketUpdate(ticketKey, card);
        });

        const removeBtn = card.querySelector('.remove-additional-ticket-btn');
        removeBtn.addEventListener('click', () => {
            this.removeAdditionalTicket(ticketKey);
        });
    }

    updateAdditionalTicketData(ticketKey, card) {
        const ticket = this.additionalTickets.find(t => t.key === ticketKey);
        if (!ticket) return;

        ticket.yesterday = card.querySelector('.yesterday-input').value;
        ticket.today = card.querySelector('.today-input').value;
        ticket.blockers = card.querySelector('.blockers-input').value;
        ticket.completionDate = card.querySelector('.completion-date-input').value;

        // Save to storage
        this.saveAdditionalTickets();
    }

    removeAdditionalTicket(ticketKey) {
        if (!confirm(`Remove ticket ${ticketKey}?`)) {
            return;
        }

        this.additionalTickets = this.additionalTickets.filter(t => t.key !== ticketKey);
        this.saveAdditionalTickets();
        this.renderAdditionalTicketTabs();

        // Show default message or select first ticket
        if (this.additionalTickets.length > 0) {
            this.selectAdditionalTicket(this.additionalTickets[0].key);
        } else {
            const detailsContainer = this.cachedElements.selectedAdditionalTicket;
            if (detailsContainer) {
                detailsContainer.innerHTML = `
                    <div class="no-ticket-message">
                        <p>Click the + button to add a new ticket</p>
                    </div>
                `;
            }
        }
    }

    isValidTicketKey(ticketKey) {
        // Basic Jira issue key pattern PROJECT-123 (PROJECT min 2 uppercase letters)
        return /^[A-Z][A-Z0-9]+-\d+$/.test(ticketKey.trim());
    }

    async submitTicketUpdate(ticketKey, customCard = null) {
        const card = customCard || document.querySelector(`[data-ticket-key="${ticketKey}"]`);
        if (!card) return;

        if (!this.isValidTicketKey(ticketKey)) {
            alert('Invalid ticket key format. Example: PROJ-123');
            return;
        }

        const updates = this.extractUpdatesFromCard(card);
        if (!this.validateUpdates(updates)) {
            alert('Please fill in at least one field before submitting.');
            return;
        }

        const submitBtn = card.querySelector('.submit-ticket-btn');
        this.setButtonLoading(submitBtn, 'Posting...');
        try {
            await this.postUpdateToJira(ticketKey, updates);
            await this.saveUpdateHistory(ticketKey, updates);
            this.clearCardInputs(card);
            alert('Update posted successfully!');
        } catch (error) {
            console.error('Error submitting update:', error);
            const safeMessage = (error && typeof error.message === 'string') ? error.message : 'Unknown error';
            alert(`Failed to submit update: ${safeMessage}`);
        } finally {
            this.restoreButtonState(submitBtn);
        }
    }


    extractUpdatesFromCard(card) {
        return {
            yesterday: card.querySelector('.yesterday-input')?.value.trim() || '',
            today: card.querySelector('.today-input')?.value.trim() || '',
            blockers: card.querySelector('.blockers-input')?.value.trim() || '',
            completionDate: card.querySelector('.completion-date-input')?.value || ''
        };
    }

    validateUpdates(updates) {
        return updates.yesterday || updates.today || updates.blockers || updates.completionDate;
    }

    clearCardInputs(card) {
        const y = card.querySelector('.yesterday-input');
        const t = card.querySelector('.today-input');
        const b = card.querySelector('.blockers-input');
        if (y) y.value = '';
        if (t) t.value = '';
        if (b) b.value = '';
        // Don't clear completion date as it might be a planned date
    }

    async postUpdateToJira(ticketKey, updates) {
        const comment = this.formatUpdateComment(updates);

        const response = await this.makeJiraRequest(`/rest/api/3/issue/${encodeURIComponent(ticketKey)}/comment`, {
            method: 'POST',
            body: JSON.stringify({
                body: {
                    type: 'doc',
                    version: 1,
                    content: [{
                        type: 'paragraph',
                        content: [{
                            type: 'text',
                            text: comment
                        }]
                    }]
                }
            })
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            const errorMessage = Array.isArray(errorData.errorMessages) && errorData.errorMessages.length > 0
                ? errorData.errorMessages[0]
                : errorData.message || `HTTP ${response.status}: ${response.statusText}`;
            throw new Error(errorMessage);
        }
    }

    formatUpdateComment(updates) {
        let comment = 'Daily Standup Update:\n\n';

        if (updates.yesterday) {
            comment += `Yesterday: ${updates.yesterday}\n`;
        }

        if (updates.today) {
            comment += `Today: ${updates.today}\n`;
        }

        if (updates.blockers) {
            comment += `Blockers: ${updates.blockers}\n`;
        }

        if (updates.completionDate) {
            const formattedDate = new Date(updates.completionDate).toLocaleDateString();
            comment += `Completion Date: ${formattedDate}\n`;
        }

        return comment;
    }

    async saveUpdateHistory(ticketKey, updates) {
        try {
            const result = await chrome.storage.local.get(['updateHistory']);
            const history = result.updateHistory || [];

            history.unshift({
                ticketKey,
                updates,
                timestamp: new Date().toISOString()
            });

            // Keep only last 50 entries
            if (history.length > 50) {
                history.splice(50);
            }

            await chrome.storage.local.set({ updateHistory: history });
        } catch (error) {
            console.error('Error saving update history:', error);
        }
    }

    async showHistory() {
        try {
            const result = await chrome.storage.local.get(['updateHistory']);
            const history = result.updateHistory || [];

            const historyContent = document.getElementById('historyContent');

            if (history.length === 0) {
                historyContent.innerHTML = '<p>No update history found.</p>';
            } else {
                historyContent.innerHTML = history.map(entry => {
                    const safeKey = this.sanitizeHTML(entry.ticketKey || '');
                    const safeYesterday = entry.updates.yesterday ? this.sanitizeHTML(entry.updates.yesterday) : '';
                    const safeToday = entry.updates.today ? this.sanitizeHTML(entry.updates.today) : '';
                    const safeBlockers = entry.updates.blockers ? this.sanitizeHTML(entry.updates.blockers) : '';
                    const safeCompletion = entry.updates.completionDate ? new Date(entry.updates.completionDate).toLocaleDateString() : '';
                    return `
                        <div class="history-item">
                            <h4>${safeKey}</h4>
                            <div class="date">${new Date(entry.timestamp).toLocaleString()}</div>
                            <div class="update-content">
                                ${safeYesterday ? `<strong>Yesterday:</strong> ${safeYesterday}<br>` : ''}
                                ${safeToday ? `<strong>Today:</strong> ${safeToday}<br>` : ''}
                                ${safeBlockers ? `<strong>Blockers:</strong> ${safeBlockers}<br>` : ''}
                                ${safeCompletion ? `<strong>Completion Date:</strong> ${safeCompletion}<br>` : ''}
                            </div>
                        </div>`;
                }).join('');
            }

            document.getElementById('historyModal').classList.remove('hidden');
        } catch (error) {
            console.error('Error loading history:', error);
            alert('Failed to load update history');
        }
    }

    hideHistory() {
        document.getElementById('historyModal').classList.add('hidden');
    }

    async clearHistory() {
        if (!confirm('Clear all saved update history? This cannot be undone.')) return;
        try {
            await chrome.storage.local.set({ updateHistory: [] });
            const historyContent = document.getElementById('historyContent');
            if (historyContent) {
                historyContent.innerHTML = '<p>No update history found.</p>';
            }
        } catch (e) {
            console.error('Failed to clear history', e);
            alert('Failed to clear history. See console for details.');
        }
    }

    async makeJiraRequest(endpoint, options = {}) {
        if (!this.jiraConfig || !this.jiraConfig.domain || !this.jiraConfig.email || !this.jiraConfig.apiToken) {
            throw new Error('Missing Jira configuration. Please configure settings.');
        }

        const url = `https://${this.jiraConfig.domain}.atlassian.net${endpoint}`;
        const auth = btoa(`${this.jiraConfig.email}:${this.jiraConfig.apiToken}`);

        const defaultOptions = {
            headers: {
                'Authorization': `Basic ${auth}`,
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            }
        };

        const finalOptions = {
            ...defaultOptions,
            ...options,
            headers: {
                ...defaultOptions.headers,
                ...options.headers
            }
        };

        return fetch(url, finalOptions);
    }
}

// Initialize the extension when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new StandupExtension();
});
