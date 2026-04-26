/**
 * 输血安全规则核查系统 - 交互模式
 */

import inquirer from 'inquirer';
import chalk from 'chalk';
import { RuleEngine, toConsoleString } from '../engine/ruleEngine';
import { TransfusionRequest, PatientRecord, BloodUsageRecord } from '../types';

/**
 * 启动交互式核查模式
 */
export async function interactiveMode(): Promise<void> {
  console.log(chalk.cyan('\n=== 输血安全规则核查系统 - 交互模式 ===\n'));
  console.log(chalk.gray('请按照提示输入输血申请单信息\n'));

  try {
    // 初始化规则引擎
    const engine = new RuleEngine({
      rulesPath: './rules',
      debugMode: false,
    });
    engine.loadRules();

    // 交互式提问
    const answers = await inquirer.prompt([
      {
        type: 'input',
        name: 'requestId',
        message: '申请单ID:',
        default: `REQ-${Date.now()}`,
        validate: (input: string) => input.length > 0 || '申请单ID不能为空',
      },
      {
        type: 'input',
        name: 'patientId',
        message: '患者ID:',
        default: 'P001',
        validate: (input: string) => input.length > 0 || '患者ID不能为空',
      },
      {
        type: 'list',
        name: 'aboType',
        message: 'ABO血型:',
        choices: ['A', 'B', 'AB', 'O'],
        default: 'A',
      },
      {
        type: 'list',
        name: 'rhType',
        message: 'Rh血型:',
        choices: ['阳性', '阴性'],
        default: '阳性',
      },
      {
        type: 'list',
        name: 'bloodProductType',
        message: '血品类型:',
        choices: ['红细胞', '血浆', '血小板', '冷沉淀', '全血'],
        default: '红细胞',
      },
      {
        type: 'number',
        name: 'volume',
        message: '申请血量（单位）:',
        default: 2,
        validate: (input: number) => input > 0 || '血量必须大于0',
      },
      {
        type: 'list',
        name: 'urgency',
        message: '紧急程度:',
        choices: ['常规', '急诊', '危重'],
        default: '常规',
      },
      {
        type: 'input',
        name: 'department',
        message: '申请科室:',
        default: '内科',
      },
      {
        type: 'input',
        name: 'doctor',
        message: '申请医生:',
        default: '张医生',
      },
      {
        type: 'input',
        name: 'crossMatchId',
        message: '交叉配血记录ID (可选):',
        default: '',
      },
      {
        type: 'confirm',
        name: 'confirm',
        message: '是否确认提交核查?',
        default: true,
      },
    ]);

    if (!answers.confirm) {
      console.log(chalk.yellow('\n已取消操作'));
      return;
    }

    // 构建输血申请单
    const request: TransfusionRequest = {
      requestId: answers.requestId,
      patientId: answers.patientId,
      aboType: answers.aboType,
      rhType: answers.rhType,
      bloodProductType: answers.bloodProductType,
      volume: answers.volume,
      requestTime: new Date().toISOString(),
      department: answers.department,
      urgency: answers.urgency as any,
      doctor: answers.doctor,
      crossMatchId: answers.crossMatchId || undefined,
    };

    // 构建患者档案（简化版，交互模式不需要完整患者信息）
    const patient: PatientRecord = {
      patientId: answers.patientId,
      name: '患者',
      gender: '未知',
      age: 0,
      aboType: answers.aboType,
      rhType: answers.rhType,
      ward: answers.department,
      bedNumber: '',
      diagnosis: '',
      transfusionHistory: [],
      allergyHistory: [],
      infectiousHistory: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 执行核查
    console.log(chalk.cyan('\n正在核查...\n'));
    const startTime = Date.now();
    const result = await engine.evaluate(request, patient, []);
    const elapsedMs = Date.now() - startTime;

    // 添加耗时信息
    const resultWithTiming = {
      ...result,
      elapsedMs,
    } as any;

    // 输出结果
    const outputStr = toConsoleString(resultWithTiming);
    console.log(chalk.white(outputStr));

    // 打印耗时
    console.log(chalk.gray(`\n核查耗时: ${elapsedMs}ms`));

  } catch (error) {
    console.error(chalk.red(`\n错误: ${(error as Error).message}`));
    process.exit(1);
  }
}