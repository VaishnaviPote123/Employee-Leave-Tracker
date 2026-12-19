import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import api from './api';
import App from './App';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() }
}));

const employee = { _id: 'employee-1', name: 'Alex Employee', department: 'Operations' };
const colleague = { _id: 'employee-2', name: 'Sam Colleague', department: 'Operations' };
const shiftDate = '2026-12-20T00:00:00.000Z';

const rota = {
  _id: 'rota-1',
  startDate: shiftDate,
  endDate: shiftDate,
  department: 'Operations',
  revision: 1,
  status: 'Published',
  assignments: [
    { _id: 'assignment-1', employee, date: shiftDate, shift: { _id: 'shift-morning', name: 'Morning', startTime: '09:00', endTime: '17:00' } },
    { _id: 'assignment-2', employee: colleague, date: shiftDate, shift: { _id: 'shift-afternoon', name: 'Afternoon', startTime: '13:00', endTime: '21:00' } }
  ],
  employees: [employee, colleague],
  leaves: []
};
const rotaWithoutPartner = { ...rota, assignments: [rota.assignments[0]], employees: [employee] };

const setUser = role => {
  localStorage.setItem('slt_user', JSON.stringify({
    _id: employee._id,
    name: employee.name,
    department: employee.department,
    role
  }));
  localStorage.setItem('slt_token', 'test-token');
};

describe('emergency shift swaps', () => {
  afterEach(cleanup);

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('submits the emergency flag from the rota swap form', async () => {
    setUser('Employee');
    api.get.mockImplementation(path => Promise.resolve({ data: path === '/rota' ? [rota] : {} }));
    api.post.mockResolvedValue({ data: {} });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Rota/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Request swap' }));
    fireEvent.click(screen.getByLabelText('Mark as an emergency request for manager attention'));
    expect(screen.getByRole('option', { name: 'Night Shift · No colleague scheduled' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Shift to swap to'), { target: { value: 'AFT' } });
    fireEvent.change(screen.getByLabelText('Colleague on that shift'), { target: { value: 'assignment-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit emergency request' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/swaps', {
        assignment: 'assignment-1',
        requestedAssignment: 'assignment-2',
        requestedWith: colleague._id,
        note: '',
        emergency: true
      });
    });

  });

  it('submits regular requests without emergency priority by default', async () => {
    setUser('Employee');
    api.get.mockImplementation(path => Promise.resolve({ data: path === '/rota' ? [rota] : {} }));
    api.post.mockResolvedValue({ data: {} });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Rota/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Request swap' }));
    fireEvent.change(screen.getByLabelText('Shift to swap to'), { target: { value: 'AFT' } });
    fireEvent.change(screen.getByLabelText('Colleague on that shift'), { target: { value: 'assignment-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/swaps', {
        assignment: 'assignment-1',
        requestedAssignment: 'assignment-2',
        requestedWith: colleague._id,
        note: '',
        emergency: false
      });
    });
  });

  it('shows an emergency badge in the swap review list', async () => {
    setUser('Admin');
    api.get.mockImplementation(path => Promise.resolve({
      data: path === '/swaps'
        ? [{ _id: 'swap-1', requester: employee, requestedWith: colleague, note: 'Urgent', emergency: true, status: 'Pending' }]
        : {}
    }));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Swaps/ }));

    expect(await screen.findByText('Emergency')).toBeTruthy();
  });

  it('lets an employee view swap requests involving them', async () => {
    setUser('Employee');
    api.get.mockImplementation(path => Promise.resolve({
      data: path === '/swaps'
        ? [{ _id: 'swap-1', requester: employee, requestedWith: colleague, note: 'Urgent', emergency: true, status: 'Pending' }]
        : path === '/rota' ? [rota] : {}
    }));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Swaps' }));

    expect(await screen.findByText('Emergency')).toBeTruthy();
    expect(screen.getAllByText('Alex Employee')).toHaveLength(2);
  });

  it('lets an employee choose a shift and colleague from the Swaps page', async () => {
    setUser('Employee');
    api.get.mockImplementation(path => Promise.resolve({ data: path === '/rota' ? [rota] : [] }));
    api.post.mockResolvedValue({ data: {} });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Swaps' }));
    fireEvent.change(await screen.findByLabelText('My shift'), { target: { value: 'assignment-1' } });
    fireEvent.change(screen.getByLabelText('Shift to swap to'), { target: { value: 'AFT' } });
    fireEvent.change(screen.getByLabelText('Colleague on that shift'), { target: { value: 'assignment-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/swaps', {
        assignment: 'assignment-1',
        requestedAssignment: 'assignment-2',
        requestedWith: colleague._id,
        note: '',
        emergency: false
      });
    });

  });

  it('shows fixed Morning, Afternoon, and Night choices while disabling unavailable types', async () => {
    setUser('Employee');
    api.get.mockImplementation(path => Promise.resolve({ data: path === '/rota' ? [rota] : [] }));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Swaps' }));
    fireEvent.change(await screen.findByLabelText('My shift'), { target: { value: 'assignment-1' } });

    const targetShift = screen.getByLabelText('Shift to swap to');
    expect(screen.getByRole('group', { name: 'Morning Shift' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Afternoon Shift' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Night Shift' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Morning Shift · Current shift' }).disabled).toBe(true);
    expect(screen.getByRole('option', { name: 'Afternoon Shift' }).disabled).toBe(false);
    expect(screen.getByRole('option', { name: 'Night Shift · No colleague scheduled' }).disabled).toBe(true);
    expect(targetShift.options).toHaveLength(4);
  });

  it('shows the request action and explains when no colleague has a matching shift', async () => {
    setUser('Employee');
    api.get.mockImplementation(path => Promise.resolve({ data: path === '/rota' ? [rotaWithoutPartner] : {} }));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Rota' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Request swap' }));

    expect(await screen.findByText('No colleagues with a shift on this date are available to exchange.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit request' }).disabled).toBe(true);
  });

  it('excludes colleagues working the same shift type from the rota swap options', async () => {
    const sameShiftRota = {
      ...rota,
      assignments: [
        rota.assignments[0],
        { ...rota.assignments[1], shift: rota.assignments[0].shift }
      ]
    };
    setUser('Employee');
    api.get.mockImplementation(path => Promise.resolve({ data: path === '/rota' ? [sameShiftRota] : {} }));

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Rota/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Request swap' }));

    expect(await screen.findByText('No colleagues are working a different shift type on this date.')).toBeTruthy();
  });
});

describe('account registration', () => {
  afterEach(cleanup);

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  describe('employee dashboard leave balance', () => {
    afterEach(cleanup);

    beforeEach(() => {
      localStorage.clear();
      vi.clearAllMocks();
    });

    it('shows remaining yearly leave days and keeps the employee status active', async () => {
      setUser('Employee');
      api.get.mockImplementation(path => Promise.resolve({
        data: path === '/dashboard'
          ? { leaveBalance: { year: 2026, allowance: 40, used: 5, remaining: 35 } }
          : {}
      }));

      render(<App />);

      expect(await screen.findByText('Leaves remaining')).toBeTruthy();
      expect(screen.getByText('35')).toBeTruthy();
      expect(screen.getByText('5 of 40 leaves used in 2026')).toBeTruthy();
      expect(screen.getByText('Active')).toBeTruthy();
    });
  });

  it('submits the selected department and requested role', async () => {
    api.get.mockImplementation(path => Promise.resolve({
      data: path === '/departments' ? ['Information Technology', 'Operations'] : []
    }));
    api.post.mockResolvedValue({
      data: { message: 'Employee account created. Your Manager role request is pending Admin review.' }
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    fireEvent.change(await screen.findByLabelText('Department'), { target: { value: 'Operations' } });
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'New User' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText(/Role/), { target: { value: 'Manager' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/auth/register', {
        name: 'New User',
        email: 'new@example.com',
        password: 'password123',
        department: 'Operations',
        requestedRole: 'Manager'
      });
    });
    expect(await screen.findByText(/pending Admin review/)).toBeTruthy();
  });

  it('lets an Admin approve a requested role from employee management', async () => {
    setUser('Admin');
    api.get.mockImplementation(path => Promise.resolve({
      data: path === '/employees'
        ? [{ ...employee, requestedRole: 'Manager', role: 'Employee', active: true }]
        : {}
    }));
    api.patch.mockResolvedValue({ data: {} });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Employees' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve Manager' }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/employees/employee-1/role-request', { status: 'Approved' });
    });
  });
});
