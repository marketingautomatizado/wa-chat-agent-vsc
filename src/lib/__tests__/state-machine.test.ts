import { STEPS, REPROMPTS, getStep, isComplete, STEP_COUNT } from '@/lib/state-machine'

describe('STEPS', () => {
  it('has 7 steps (greeting + 5 fields + complete)', () => {
    expect(STEPS).toHaveLength(7)
  })

  it('first step is greeting with extract: false', () => {
    expect(STEPS[0].id).toBe('greeting')
    expect(STEPS[0].extract).toBe(false)
  })

  it('last step is complete with extract: false', () => {
    expect(STEPS[6].id).toBe('complete')
    expect(STEPS[6].extract).toBe(false)
  })

  it('steps 1-5 all have extract: true', () => {
    for (let i = 1; i <= 5; i++) {
      expect(STEPS[i].extract).toBe(true)
    }
  })

  it('each step has en and fr prompt', () => {
    STEPS.forEach(step => {
      expect(typeof step.prompt.en).toBe('string')
      expect(typeof step.prompt.fr).toBe('string')
    })
  })
})

describe('validators', () => {
  it('email validator accepts valid email', () => {
    expect(STEPS[3].validate('user@example.com')).toBe(true)
  })

  it('email validator rejects missing @', () => {
    expect(STEPS[3].validate('notanemail')).toBe(false)
  })

  it('phone validator accepts 10 digits', () => {
    expect(STEPS[4].validate('5145550123')).toBe(true)
  })

  it('phone validator accepts formatted number', () => {
    expect(STEPS[4].validate('(514) 555-0123')).toBe(true)
  })

  it('phone validator accepts anything (field is optional)', () => {
    expect(STEPS[4].validate('123456')).toBe(true)
    expect(STEPS[4].validate('')).toBe(true)
    expect(STEPS[4].validate('skip')).toBe(true)
  })

  it('notEmpty rejects whitespace-only string', () => {
    expect(STEPS[1].validate('   ')).toBe(false)
  })
})

describe('getStep', () => {
  it('returns step at given index', () => {
    expect(getStep(0).id).toBe('greeting')
    expect(getStep(1).id).toBe('first_name')
  })

  it('clamps to last step when index is out of bounds', () => {
    expect(getStep(99).id).toBe('complete')
  })
})

describe('isComplete', () => {
  it('returns false for steps 0-5', () => {
    for (let i = 0; i <= 5; i++) expect(isComplete(i)).toBe(false)
  })

  it('returns true for step 6 and above', () => {
    expect(isComplete(6)).toBe(true)
    expect(isComplete(99)).toBe(true)
  })
})

describe('REPROMPTS', () => {
  it('has en and fr entries for each collectable field', () => {
    const fields = ['first_name', 'last_name', 'email', 'phone', 'reason'] as const
    fields.forEach(f => {
      expect(typeof REPROMPTS[f].en).toBe('string')
      expect(typeof REPROMPTS[f].fr).toBe('string')
    })
  })
})
