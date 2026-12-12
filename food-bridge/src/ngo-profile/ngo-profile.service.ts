import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { isUniqueViolation } from '../common/database-helpers.js';
import { NgoProfile } from './entities/ngo-profile.entity.js';
import { UpdateNgoDto } from '../auth/dto/update-ngo.dto.js';

@Injectable()
export class NgoProfileService {
    async createProfile(manager:EntityManager,userId:string,regNo:string,address:string):Promise<NgoProfile>{
        const ngoRepository= manager.getRepository(NgoProfile);
        const profile=ngoRepository.create({
            userId,regNo,address
        });

        return this.saveProfile(manager, profile);
    }

    async updateProfile(manager:EntityManager,userId:string,dto:UpdateNgoDto):Promise<NgoProfile>{
        const ngoRepository = manager.getRepository(NgoProfile);
        const profile = await ngoRepository.findOne({
            where: { userId },
            lock: { mode: 'pessimistic_write' },
        });

        if (!profile) {
            throw new NotFoundException('NGO profile not found!');
        }

        if (dto.regNo !== undefined) profile.regNo = dto.regNo;
        if (dto.address !== undefined) profile.address = dto.address;

        return this.saveProfile(manager, profile);
    }

    private async saveProfile(manager: EntityManager, profile: NgoProfile): Promise<NgoProfile> {
        try {
            return await manager.save(profile);
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw new ConflictException('An NGO with this registration number already exists.');
            }
            throw error;
        }
    }
}
