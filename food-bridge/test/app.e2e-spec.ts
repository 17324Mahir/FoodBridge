import { randomUUID } from 'node:crypto';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { UserRole } from '../src/common/user-role.enum.js';
import { Donation } from '../src/donations/entities/donation.entity.js';
import { Reservation } from '../src/reservations/entities/reservation.entity.js';
import { ReservationExpiryService } from '../src/reservations/reservation-expiry.service.js';
import { User } from '../src/users/entities/user.entity.js';

const password = 'A test-only password 42!';
const address = '12 Test Street';
const runId = randomUUID();

function identity(name: string) {
  return {
    name,
    email: `${randomUUID()}@example.com`,
    phone: randomUUID(),
  };
}

describe('FoodBridge API', () => {
  let app: INestApplication<App>;
  let database: DataSource;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    database = app.get(DataSource);
  });

  afterAll(async () => {
    await app?.close();
  });

  function api() {
    return request(app.getHttpServer());
  }

  async function signIn(email: string) {
    const { text } = await api()
      .post('/auth/login')
      .send({ emailOrPhone: email, password })
      .expect(201);
    return text;
  }

  async function register(role: 'ngo' | 'donor' | 'volunteer', name: string) {
    const details = identity(name);
    const registration = await api()
      .post(`/auth/register/${role}`)
      .send({
        ...details,
        address,
        password,
        ...(role === 'ngo' ? { regNo: randomUUID() } : {}),
      })
      .expect(201);
    return {
      id: registration.body.user.id as string,
      token: await signIn(details.email),
    };
  }

  it('responds to the root smoke check', async () => {
    await api().get('/').expect(200).expect('Hello World!');
  });

  it('revokes a closed account across protected routes', async () => {
    const volunteer = await register('volunteer', 'Departing volunteer');
    await api()
      .delete('/auth/account')
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);
    await api()
      .get('/auth/about-me')
      .auth(volunteer.token, { type: 'bearer' })
      .expect(401);
    await api()
      .get('/food-categories')
      .auth(volunteer.token, { type: 'bearer' })
      .expect(401);
  });

  it('moves food through discovery, reservation, pickup, confirmation, and admin review', async () => {
    const adminDetails = identity('Test admin');
    const admin = await database.getRepository(User).save({
      ...adminDetails,
      password: await bcrypt.hash(password, 10),
      role: UserRole.ADMIN,
    });
    const adminAuth = await signIn(adminDetails.email);
    const donor = await register('donor', 'Donor');
    const partner = await register('donor', 'Donor colleague');
    const ngo = await register('ngo', 'Receiving NGO');
    const otherNgo = await register('ngo', 'Another NGO');
    const volunteer = await register('volunteer', 'Delivery volunteer');

    const approval = await api()
      .post(`/organizations/donors/${donor.id}/approve`)
      .auth(adminAuth, { type: 'bearer' })
      .send({})
      .expect(200);
    await api()
      .post(`/organizations/donors/${partner.id}/approve`)
      .auth(adminAuth, { type: 'bearer' })
      .send({ organizationId: approval.body.organization.id })
      .expect(200);

    await api()
      .get('/donations/available')
      .auth(ngo.token, { type: 'bearer' })
      .expect(403);
    for (const id of [ngo.id, otherNgo.id]) {
      await api()
        .patch(`/admin/ngos/${id}/toggle-verification`)
        .auth(adminAuth, { type: 'bearer' })
        .expect(200);
    }

    const category = await api()
      .post('/food-categories')
      .auth(adminAuth, { type: 'bearer' })
      .send({ name: `Prepared food ${runId}` })
      .expect(201);
    const categoryId = category.body.data.id as string;
    const invitation = await api()
      .post('/ngo-volunteers')
      .auth(ngo.token, { type: 'bearer' })
      .send({ volunteerId: volunteer.id })
      .expect(201);
    const membershipId = invitation.body.id as string;
    await api()
      .post(`/ngo-volunteers/${membershipId}/accept`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);
    await api()
      .patch('/volunteers/me/availability')
      .auth(volunteer.token, { type: 'bearer' })
      .send({ availability: 'AVAILABLE' })
      .expect(200);

    async function publish(availableFrom = Date.now() - 3_600_000) {
      const now = Date.now();
      const draft = await api()
        .post('/donations')
        .auth(donor.token, { type: 'bearer' })
        .send({
          categoryId,
          title: 'Prepared meals',
          quantity: '20',
          unit: 'MEALS',
          pickupAddress: address,
          area: 'Dhaka',
          availableFrom: new Date(availableFrom).toISOString(),
          pickupDeadline: new Date(now + 3_600_000).toISOString(),
          declaredUseByAt: new Date(now + 7_200_000).toISOString(),
        })
        .expect(201);
      const id = draft.body.data.id as string;
      await api()
        .get(`/donations/available/${id}`)
        .auth(ngo.token, { type: 'bearer' })
        .expect(404);
      await api()
        .post(`/donations/${id}/publish`)
        .auth(partner.token, { type: 'bearer' })
        .expect(200);
      return id;
    }

    async function assign(reservationId: string) {
      const offer = await api()
        .post(`/reservations/${reservationId}/assignments`)
        .auth(ngo.token, { type: 'bearer' })
        .send({ membershipId })
        .expect(201);
      const id = offer.body.id as string;
      await api()
        .post(`/assignments/${id}/accept`)
        .auth(volunteer.token, { type: 'bearer' })
        .expect(200);
      return id;
    }

    async function report(assignmentId: string) {
      const reported = await api()
        .post(`/delivery-records/assignments/${assignmentId}/report`)
        .auth(volunteer.token, { type: 'bearer' })
        .send({ deliveredQuantity: '16', recipientName: 'Community Center' })
        .expect(201);
      return reported.body.id as string;
    }

    const donationId = await publish();
    const available = await api()
      .get('/donations/available')
      .auth(ngo.token, { type: 'bearer' })
      .query({ categoryId, area: 'dhaka' })
      .expect(200);
    expect(available.body.data).toHaveLength(1);
    expect(available.body.data[0]).toMatchObject({
      id: donationId,
      status: 'AVAILABLE',
    });
    expect(available.body.data[0]).not.toHaveProperty('donorUserId');

    const concurrent = await Promise.all(
      [ngo.token, ngo.token].map((token) =>
        api()
          .post('/reservations')
          .auth(token, { type: 'bearer' })
          .send({ donationId }),
      ),
    );
    expect(
      concurrent.map(({ status }) => status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
    const reservationId = concurrent.find(({ status }) => status === 201)!.body
      .id as string;
    await api()
      .get(`/reservations/${reservationId}`)
      .auth(partner.token, { type: 'bearer' })
      .expect(200);
    await api()
      .get(`/donations/available/${donationId}`)
      .auth(ngo.token, { type: 'bearer' })
      .expect(404);

    const assignmentId = await assign(reservationId);
    for (const account of [ngo, volunteer]) {
      await api()
        .delete('/auth/account')
        .auth(account.token, { type: 'bearer' })
        .expect(409);
      await api()
        .delete(`/admin/users/${account.id}`)
        .auth(adminAuth, { type: 'bearer' })
        .expect(409);
    }
    await api()
      .delete('/volunteers/me')
      .auth(volunteer.token, { type: 'bearer' })
      .expect(409);
    await api()
      .delete(`/volunteers/${volunteer.id}`)
      .auth(adminAuth, { type: 'bearer' })
      .expect(409);
    await api()
      .post(`/assignments/${assignmentId}/pickup`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);
    const pickedUp = await api()
      .get(`/donations/${donationId}`)
      .auth(donor.token, { type: 'bearer' })
      .expect(200);
    expect(pickedUp.body.data.status).toBe('PICKED_UP');

    await api()
      .post(`/delivery-records/assignments/${assignmentId}/report`)
      .auth(volunteer.token, { type: 'bearer' })
      .send({ deliveredQuantity: '1.5', recipientName: 'Community Center' })
      .expect(400);
    const deliveryId = await report(assignmentId);
    const reviewable = await api()
      .get('/delivery-records')
      .auth(ngo.token, { type: 'bearer' })
      .query({ status: 'REPORTED', reservationId })
      .expect(200);
    expect(reviewable.body.data).toMatchObject([
      { id: deliveryId, assignmentId },
    ]);
    await api()
      .get(`/delivery-records/${deliveryId}`)
      .auth(otherNgo.token, { type: 'bearer' })
      .expect(403);
    await api()
      .get(`/delivery-records/${deliveryId}`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);
    await api()
      .post(`/delivery-records/${deliveryId}/confirm`)
      .auth(ngo.token, { type: 'bearer' })
      .expect(200);
    const finished = await api()
      .get(`/assignments/${assignmentId}`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);
    expect(finished.body.status).toBe('COMPLETED');

    const lateDonationId = await publish(Date.now() + 600_000);
    const lateReservation = await api()
      .post('/reservations')
      .auth(ngo.token, { type: 'bearer' })
      .send({ donationId: lateDonationId })
      .expect(201);
    const lateReservationId = lateReservation.body.id as string;
    const lateAssignmentId = await assign(lateReservationId);
    await api()
      .post(`/assignments/${lateAssignmentId}/pickup`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(409);
    await database.getRepository(Donation).update(lateDonationId, {
      availableFrom: new Date(Date.now() - 3_600_000),
    });
    await api()
      .post(`/assignments/${lateAssignmentId}/pickup`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);

    const referenceTime = Date.now();
    const verifiedDeliveryTime = new Date(referenceTime - 1500).toISOString();
    const afterUseByTime = new Date(referenceTime - 100).toISOString();
    await database.getRepository(Reservation).update(lateReservationId, {
      pickedUpAt: new Date(referenceTime - 3000),
    });
    await database.getRepository(Donation).update(lateDonationId, {
      pickupDeadline: new Date(referenceTime - 2000),
      declaredUseByAt: new Date(referenceTime - 1000),
    });
    const lateDeliveryId = await report(lateAssignmentId);
    await api()
      .post(`/delivery-records/${lateDeliveryId}/confirm`)
      .auth(ngo.token, { type: 'bearer' })
      .expect(409);

    const queue = await api()
      .get('/delivery-records')
      .auth(adminAuth, { type: 'bearer' })
      .query({ needsReview: true, reservationId: lateReservationId })
      .expect(200);
    expect(queue.body.data).toMatchObject([
      { id: lateDeliveryId, requiresAdminReview: true },
    ]);

    const resolutionPath = `/delivery-records/${lateDeliveryId}/resolve`;
    const decision = {
      decision: 'CONFIRM',
      reason: 'Verified against the receiving log.',
    };
    await api()
      .post(resolutionPath)
      .auth(ngo.token, { type: 'bearer' })
      .send({
        ...decision,
        deliveredAt: verifiedDeliveryTime,
      })
      .expect(403);
    await api()
      .post(resolutionPath)
      .auth(adminAuth, { type: 'bearer' })
      .send({
        ...decision,
        deliveredAt: afterUseByTime,
      })
      .expect(400);

    const resolved = await api()
      .post(resolutionPath)
      .auth(adminAuth, { type: 'bearer' })
      .send({ ...decision, deliveredAt: verifiedDeliveryTime })
      .expect(200);
    expect(resolved.body).toMatchObject({
      status: 'CONFIRMED',
      reviewedById: admin.userId,
      reviewReason: decision.reason,
      requiresAdminReview: false,
    });

    const disputedDonationId = await publish();
    const disputedReservation = await api()
      .post('/reservations')
      .auth(ngo.token, { type: 'bearer' })
      .send({ donationId: disputedDonationId })
      .expect(201);
    const disputedReservationId = disputedReservation.body.id as string;
    const disputedAssignmentId = await assign(disputedReservationId);
    await api()
      .post(`/assignments/${disputedAssignmentId}/pickup`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);
    const disputedId = await report(disputedAssignmentId);
    await api()
      .post(`/delivery-records/${disputedId}/dispute`)
      .auth(ngo.token, { type: 'bearer' })
      .send({ reason: 'Receiving log has no matching entry.' })
      .expect(200);
    const rejected = await api()
      .post(`/delivery-records/${disputedId}/resolve`)
      .auth(adminAuth, { type: 'bearer' })
      .send({ decision: 'REJECT', reason: 'Delivery could not be verified.' })
      .expect(200);
    expect(rejected.body).toMatchObject({
      status: 'REJECTED',
      reservationStatus: 'FAILED',
      disputeReason: 'Receiving log has no matching entry.',
      requiresAdminReview: false,
    });
    const rejectedAssignment = await api()
      .get(`/assignments/${disputedAssignmentId}`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);
    expect(rejectedAssignment.body.status).toBe('CANCELLED');

    const expiredDonationId = await publish();
    const expiring = await api()
      .post('/reservations')
      .auth(ngo.token, { type: 'bearer' })
      .send({ donationId: expiredDonationId })
      .expect(201);
    const expiringReservationId = expiring.body.id as string;
    const expiringAssignmentId = await assign(expiringReservationId);
    await database.getRepository(Donation).update(expiredDonationId, {
      pickupDeadline: new Date(Date.now() - 1000),
    });
    await app.get(ReservationExpiryService).expireOverdueDonations();

    const expired = await api()
      .get(`/donations/${expiredDonationId}`)
      .auth(donor.token, { type: 'bearer' })
      .expect(200);
    expect(expired.body.data.status).toBe('EXPIRED');
    const cancelled = await api()
      .get(`/assignments/${expiringAssignmentId}`)
      .auth(volunteer.token, { type: 'bearer' })
      .expect(200);
    expect(cancelled.body).toMatchObject({
      status: 'CANCELLED',
      reservationStatus: 'EXPIRED',
    });

    const totals = await api()
      .get('/reports/ngo')
      .auth(ngo.token, { type: 'bearer' })
      .expect(200);
    expect(totals.body.confirmedQuantityByUnit).toEqual([
      { unit: 'MEALS', totalQuantity: '32.00' },
    ]);
  }, 30_000);
});
