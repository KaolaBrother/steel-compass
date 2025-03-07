extends Area3D

class_name Bonus

# 奖励类型枚举
enum BonusType {
	INVINCIBILITY,  # 玩家坦克无敌10秒
	EAGLE_SHIELD,   # 老鹰周边围墙升级为钢铁，持续时间20秒
	MISSILE_STRIKE, # 玩家坦克向所有敌方坦克每辆发射一枚跟踪飞弹
	FREEZE_ENEMIES, # 敌方坦克停止行动和开炮10秒
	EXTRA_LIFE,     # 玩家坦克增加一条生命
	AIR_SUPPORT     # 呼叫空中支援轰炸机
}

# 奖励属性
var bonus_type: int = -1  # 奖励类型，初始为-1表示未设置
var lifetime: float = 15.0  # 奖励包存在时间
var rotation_speed: float = 1.0  # 旋转速度
var bounce_height: float = 0.3  # 弹跳高度
var bounce_speed: float = 2.0  # 弹跳速度
var initial_position: Vector3  # 初始位置
var collected: bool = false  # 标记奖励包是否已经被收集

# 信号
signal bonus_collected(bonus_type)

func _ready():
	# 连接碰撞信号
	body_entered.connect(_on_body_entered)
	
	# 随机选择奖励类型
	_select_random_bonus_type()
	
	# 创建奖励包模型
	_create_bonus_model()
	
	# 记录初始位置
	initial_position = global_position

func _physics_process(delta: float) -> void:
	# 减少生命周期
	lifetime -= delta
	if lifetime <= 0:
		queue_free()
		return
	
	# 旋转奖励包
	rotate_y(rotation_speed * delta)
	
	# 弹跳效果
	var bounce_offset = sin(Time.get_ticks_msec() / 1000.0 * bounce_speed) * bounce_height
	global_position.y = initial_position.y + bounce_offset
	
	# 闪烁效果（当剩余时间不足5秒时）
	if lifetime < 5.0:
		var blink_rate = 5.0 - lifetime  # 闪烁速率随时间增加
		var visibility = sin(Time.get_ticks_msec() / 100.0 * blink_rate) > 0
		visible = visibility

# 随机选择奖励类型
func _select_random_bonus_type() -> void:
	var types = [
		BonusType.INVINCIBILITY,
		BonusType.EAGLE_SHIELD,
		BonusType.MISSILE_STRIKE,
		BonusType.FREEZE_ENEMIES,
		BonusType.EXTRA_LIFE,
		BonusType.AIR_SUPPORT
	]
	
	bonus_type = types[randi() % types.size()]

# 创建奖励包模型
func _create_bonus_model() -> void:
	# 创建奖励包基础盒子
	var box = CSGBox3D.new()
	box.name = "BonusBox"
	box.size = Vector3(1.0, 1.0, 1.0)
	
	# 设置基础材质
	var box_material = StandardMaterial3D.new()
	box_material.albedo_color = Color(0.8, 0.8, 0.8)  # 银色
	box_material.metallic = 0.7
	box_material.roughness = 0.2
	box.material = box_material
	
	add_child(box)
	
	# 添加奖励类型标志
	var symbol = _create_bonus_symbol(bonus_type)
	symbol.position = Vector3(0, 0, -0.51)  # 放在盒子前面
	box.add_child(symbol)
	
	# 添加发光效果
	var glow = OmniLight3D.new()
	glow.name = "Glow"
	glow.light_color = _get_bonus_color(bonus_type)
	glow.light_energy = 1.0
	glow.omni_range = 3.0
	add_child(glow)
	
	# 添加粒子效果
	_add_particle_effect()
	
	# 添加碰撞形状
	var collision_shape = CollisionShape3D.new()
	var box_shape = BoxShape3D.new()
	box_shape.size = Vector3(1.2, 1.2, 1.2)  # 略大于视觉模型
	collision_shape.shape = box_shape
	add_child(collision_shape)

# 创建奖励类型符号
func _create_bonus_symbol(type: int) -> Node3D:
	var symbol = CSGCombiner3D.new()
	symbol.name = "Symbol"
	
	match type:
		BonusType.INVINCIBILITY:
			# 创建盾牌符号
			var shield = CSGSphere3D.new()
			shield.radius = 0.3
			shield.operation = CSGShape3D.OPERATION_UNION
			
			var cutout = CSGSphere3D.new()
			cutout.radius = 0.25
			cutout.position = Vector3(0, 0, -0.1)
			cutout.operation = CSGShape3D.OPERATION_SUBTRACTION
			
			symbol.add_child(shield)
			symbol.add_child(cutout)
			
		BonusType.EAGLE_SHIELD:
			# 创建老鹰符号
			var base = CSGBox3D.new()
			base.size = Vector3(0.5, 0.1, 0.1)
			base.position = Vector3(0, -0.2, 0)
			
			var wing1 = CSGBox3D.new()
			wing1.size = Vector3(0.3, 0.4, 0.1)
			wing1.position = Vector3(-0.2, 0, 0)
			wing1.rotation_degrees = Vector3(0, 0, 30)
			
			var wing2 = CSGBox3D.new()
			wing2.size = Vector3(0.3, 0.4, 0.1)
			wing2.position = Vector3(0.2, 0, 0)
			wing2.rotation_degrees = Vector3(0, 0, -30)
			
			symbol.add_child(base)
			symbol.add_child(wing1)
			symbol.add_child(wing2)
			
		BonusType.MISSILE_STRIKE:
			# 创建导弹符号
			var missile = CSGCylinder3D.new()
			missile.radius = 0.1
			missile.height = 0.5
			missile.position = Vector3(0, 0, 0)
			
			var head = CSGSphere3D.new()
			head.radius = 0.1
			head.position = Vector3(0, 0.25, 0)
			
			var fin1 = CSGBox3D.new()
			fin1.size = Vector3(0.2, 0.1, 0.05)
			fin1.position = Vector3(0.1, -0.15, 0)
			
			var fin2 = CSGBox3D.new()
			fin2.size = Vector3(0.2, 0.1, 0.05)
			fin2.position = Vector3(-0.1, -0.15, 0)
			
			symbol.add_child(missile)
			symbol.add_child(head)
			symbol.add_child(fin1)
			symbol.add_child(fin2)
			
		BonusType.FREEZE_ENEMIES:
			# 创建雪花符号
			var center = CSGSphere3D.new()
			center.radius = 0.05
			
			var spoke1 = CSGBox3D.new()
			spoke1.size = Vector3(0.5, 0.05, 0.05)
			
			var spoke2 = CSGBox3D.new()
			spoke2.size = Vector3(0.5, 0.05, 0.05)
			spoke2.rotation_degrees = Vector3(0, 0, 60)
			
			var spoke3 = CSGBox3D.new()
			spoke3.size = Vector3(0.5, 0.05, 0.05)
			spoke3.rotation_degrees = Vector3(0, 0, 120)
			
			symbol.add_child(center)
			symbol.add_child(spoke1)
			symbol.add_child(spoke2)
			symbol.add_child(spoke3)
			
		BonusType.EXTRA_LIFE:
			# 创建心形符号
			var left_half = CSGSphere3D.new()
			left_half.radius = 0.2
			left_half.position = Vector3(-0.1, 0.1, 0)
			
			var right_half = CSGSphere3D.new()
			right_half.radius = 0.2
			right_half.position = Vector3(0.1, 0.1, 0)
			
			var bottom = CSGBox3D.new()
			bottom.size = Vector3(0.4, 0.4, 0.1)
			bottom.position = Vector3(0, -0.1, 0)
			bottom.rotation_degrees = Vector3(0, 0, 45)
			
			symbol.add_child(left_half)
			symbol.add_child(right_half)
			symbol.add_child(bottom)
			
		BonusType.AIR_SUPPORT:
			# 创建轰炸机符号
			var body = CSGBox3D.new()
			body.size = Vector3(0.35, 0.08, 0.15)
			body.position = Vector3(0, 0.05, 0)
			
			var wing = CSGBox3D.new()
			wing.size = Vector3(0.1, 0.02, 0.4)
			wing.position = Vector3(0, 0.1, 0)
			
			var bomb1 = CSGSphere3D.new()
			bomb1.radius = 0.05
			bomb1.position = Vector3(0, -0.1, 0)
			
			var bomb2 = CSGSphere3D.new()
			bomb2.radius = 0.05
			bomb2.position = Vector3(0.15, -0.15, 0)
			
			var bomb3 = CSGSphere3D.new()
			bomb3.radius = 0.05
			bomb3.position = Vector3(-0.15, -0.15, 0)
			
			symbol.add_child(body)
			symbol.add_child(wing)
			symbol.add_child(bomb1)
			symbol.add_child(bomb2)
			symbol.add_child(bomb3)
	
	# 设置符号材质
	var symbol_material = StandardMaterial3D.new()
	symbol_material.albedo_color = _get_bonus_color(type)
	symbol_material.emission_enabled = true
	symbol_material.emission = _get_bonus_color(type)
	symbol_material.emission_energy_multiplier = 2.0
	
	# 应用材质到所有子节点
	for child in symbol.get_children():
		child.material = symbol_material
	
	return symbol

# 获取奖励颜色
func _get_bonus_color(type: int) -> Color:
	match type:
		BonusType.INVINCIBILITY:
			return Color(1.0, 0.8, 0.0)  # 金色
		BonusType.EAGLE_SHIELD:
			return Color(0.5, 0.5, 1.0)  # 蓝色
		BonusType.MISSILE_STRIKE:
			return Color(1.0, 0.0, 0.0)  # 红色
		BonusType.FREEZE_ENEMIES:
			return Color(0.0, 0.8, 1.0)  # 青色
		BonusType.EXTRA_LIFE:
			return Color(0.0, 1.0, 0.0)  # 绿色
		BonusType.AIR_SUPPORT:
			return Color(1.0, 0.0, 1.0)  # 紫色
		_:
			return Color(1.0, 1.0, 1.0)  # 白色

# 添加粒子效果
func _add_particle_effect() -> void:
	var particles = CPUParticles3D.new()
	particles.name = "Particles"
	particles.emitting = true
	particles.amount = 20
	particles.lifetime = 1.0
	particles.one_shot = false
	particles.explosiveness = 0.0
	particles.randomness = 0.5
	
	# 设置粒子属性
	particles.mesh = SphereMesh.new()
	particles.mesh.radius = 0.05
	particles.mesh.height = 0.1
	
	# 设置发射方向和速度
	particles.direction = Vector3(0, 1, 0)
	particles.spread = 180.0
	particles.gravity = Vector3(0, 0.5, 0)
	particles.initial_velocity_min = 0.5
	particles.initial_velocity_max = 1.0
	
	# 设置粒子颜色
	particles.color = _get_bonus_color(bonus_type)
	
	# 设置粒子大小变化
	particles.scale_amount_min = 0.1
	particles.scale_amount_max = 0.2
	particles.scale_amount_curve = Curve.new()
	particles.scale_amount_curve.add_point(Vector2(0, 1.0))
	particles.scale_amount_curve.add_point(Vector2(1, 0.0))
	
	add_child(particles)

# 碰撞处理
func _on_body_entered(body: Node3D) -> void:
	# 检查是否已经被收集
	if collected:
		return
	
	# 检查碰撞体是否是玩家坦克
	if body is PlayerTank:
		# 标记为已收集
		collected = true
		
		# 储存全局位置和奖励类型
		var bonus_position = global_position
		var current_bonus_type = bonus_type
		
		# 发出信号
		emit_signal("bonus_collected", bonus_type)
		
		# 播放收集效果（传递必要的参数）
		_play_collection_effect(bonus_position, current_bonus_type)
		
		# 移除奖励包
		queue_free()

# 播放收集效果，接收位置和奖励类型作为参数
func _play_collection_effect(pos: Vector3, type: int) -> void:
	# 创建收集效果根节点
	var effect_root = Node3D.new()
	effect_root.name = "CollectionEffect"
	
	# 添加粒子效果
	var particles = CPUParticles3D.new()
	particles.emitting = true
	particles.amount = 30
	particles.lifetime = 0.5
	particles.one_shot = true
	particles.explosiveness = 1.0
	particles.direction = Vector3(0, 1, 0)
	particles.spread = 180.0
	particles.gravity = Vector3(0, 0.5, 0)
	particles.initial_velocity_min = 2.0
	particles.initial_velocity_max = 4.0
	particles.color = _get_bonus_color(type)
	
	effect_root.add_child(particles)
	
	# 添加光效
	var light = OmniLight3D.new()
	light.light_color = _get_bonus_color(type)
	light.light_energy = 5.0
	light.omni_range = 5.0
	
	effect_root.add_child(light)
	
	# 获取场景根节点并添加效果
	var scene_root = get_tree().get_root()
	scene_root.add_child(effect_root)
	
	# 设置全局位置 - 在添加到场景树后设置
	effect_root.global_position = pos
	
	# 创建动画使效果消失
	var tween = get_tree().create_tween()
	tween.tween_property(light, "light_energy", 0.0, 0.5)
	
	# 清理
	var timer = get_tree().create_timer(1.0)
	timer.timeout.connect(func(): effect_root.queue_free()) 
