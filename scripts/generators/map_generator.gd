extends Node

class_name MapGenerator

# 地图元素枚举
enum MapElement {EMPTY, BRICK, STEEL, WATER, TREES, EAGLE, PLAYER_SPAWN, ENEMY_SPAWN}

# 地图尺寸
const MAP_SIZE = Vector2(13, 13)  # 13x13的网格
const CELL_SIZE = 2.0  # 每个单元格的尺寸

# 第一关地图数据
const LEVEL_1_MAP = [
	[7, 0, 0, 0, 0, 0, 7, 0, 0, 0, 0, 0, 7],
	[0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0],
	[0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0],
	[0, 1, 4, 1, 0, 1, 4, 1, 0, 1, 4, 1, 0],
	[0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
	[0, 0, 0, 1, 0, 4, 4, 4, 0, 1, 0, 0, 0],
	[1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1],
	[2, 2, 0, 1, 1, 3, 3, 3, 1, 1, 0, 2, 2],
	[0, 0, 0, 1, 0, 1, 2, 1, 0, 1, 0, 0, 0],
	[0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0],
	[0, 1, 4, 4, 0, 0, 0, 0, 0, 4, 4, 1, 0],
	[0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0],
	[0, 0, 0, 1, 6, 1, 5, 1, 0, 1, 0, 0, 0]
]

# 第二关地图数据 - 迷宫风格
const LEVEL_2_MAP = [
	[7, 0, 0, 1, 0, 0, 7, 0, 0, 2, 0, 0, 7],
	[0, 1, 1, 1, 0, 1, 4, 1, 0, 1, 1, 1, 0],
	[0, 1, 0, 0, 0, 1, 4, 1, 0, 0, 0, 1, 0],
	[2, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 2],
	[0, 1, 1, 1, 0, 1, 4, 1, 0, 1, 0, 1, 0],
	[0, 1, 1, 1, 0, 1, 4, 1, 0, 1, 0, 1, 0],
	[4, 4, 4, 4, 0, 1, 2, 1, 0, 4, 4, 4, 4],
	[1, 1, 1, 4, 0, 3, 4, 3, 3, 4, 1, 1, 1],
	[3, 3, 3, 4, 0, 3, 3, 3, 0, 4, 1, 1, 1],
	[0, 0, 0, 0, 0, 1, 3, 1, 0, 0, 4, 4, 0],
	[0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0],
	[0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0],
	[0, 2, 0, 1, 6, 1, 5, 1, 6, 1, 4, 4, 0]
]

# 第三关地图数据 - 防御阵地
const LEVEL_3_MAP = [
	[7, 0, 7, 0, 0, 0, 7, 0, 0, 0, 7, 0, 7],
	[0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
	[0, 2, 2, 2, 0, 2, 2, 2, 0, 2, 2, 0, 0],
	[0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0],
	[0, 0, 0, 0, 4, 4, 4, 4, 4, 0, 0, 0, 0],
	[0, 2, 0, 4, 1, 1, 1, 1, 1, 4, 0, 0, 0],
	[0, 2, 0, 4, 1, 2, 2, 2, 1, 4, 0, 2, 2],
	[0, 0, 0, 4, 1, 2, 2, 2, 1, 4, 0, 0, 0],
	[1, 1, 0, 4, 1, 1, 1, 1, 1, 4, 0, 1, 1],
	[1, 2, 2, 3, 0, 0, 0, 0, 0, 3, 2, 2, 1],
	[0, 2, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0],
	[0, 2, 0, 0, 1, 1, 1, 1, 1, 2, 1, 1, 0],
	[0, 0, 0, 0, 6, 1, 5, 1, 6, 0, 1, 1, 0]
]

# 第四关地图数据 - 水网格局
const LEVEL_4_MAP = [
	[7, 0, 0, 7, 0, 0, 7, 0, 0, 7, 0, 0, 7],
	[0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0],
	[0, 1, 0, 3, 0, 1, 0, 1, 0, 3, 0, 1, 0],
	[0, 0, 0, 3, 0, 0, 0, 0, 0, 3, 0, 0, 0],
	[0, 0, 0, 3, 0, 0, 0, 0, 0, 3, 0, 0, 0],
	[3, 3, 4, 3, 0, 1, 2, 1, 0, 3, 4, 3, 3],
	[0, 0, 0, 3, 0, 2, 2, 2, 0, 3, 0, 0, 0],
	[0, 0, 0, 3, 0, 1, 2, 1, 0, 3, 0, 0, 0],
	[0, 1, 3, 3, 3, 1, 0, 1, 3, 3, 3, 1, 0],
	[0, 1, 0, 0, 4, 4, 4, 4, 4, 0, 0, 1, 0],
	[0, 1, 0, 1, 1, 1, 4, 1, 1, 1, 0, 1, 0],
	[1, 0, 0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1],
	[1, 0, 0, 1, 6, 1, 5, 1, 6, 1, 0, 0, 1]
]

# 第五关地图数据 - 最终决战
const LEVEL_5_MAP = [
	[7, 0, 7, 0, 7, 0, 7, 0, 7, 0, 7, 0, 7],
	[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
	[0, 2, 0, 1, 0, 2, 0, 2, 0, 1, 0, 2, 0],
	[0, 2, 0, 1, 0, 2, 4, 2, 0, 1, 0, 2, 0],
	[0, 0, 0, 0, 0, 4, 4, 4, 0, 0, 0, 0, 0],
	[0, 1, 2, 1, 0, 2, 4, 2, 0, 1, 2, 1, 0],
	[0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
	[3, 3, 3, 0, 1, 1, 1, 1, 1, 0, 3, 3, 3],
	[0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
	[0, 2, 0, 0, 1, 0, 1, 0, 1, 0, 0, 2, 0],
	[0, 2, 0, 1, 1, 0, 0, 0, 1, 1, 0, 2, 0],
	[0, 0, 0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 0],
	[0, 0, 0, 1, 6, 1, 5, 1, 6, 1, 0, 0, 0]
]

# 第六关地图数据 - 森林迷宫
const LEVEL_6_MAP = [
	[7, 0, 0, 0, 7, 0, 7, 0, 7, 0, 0, 0, 7],
	[0, 4, 4, 0, 0, 0, 0, 0, 0, 0, 4, 4, 0],
	[0, 4, 1, 1, 0, 2, 2, 2, 0, 1, 1, 4, 0],
	[0, 0, 1, 0, 0, 2, 0, 2, 0, 0, 1, 0, 0],
	[0, 0, 0, 0, 4, 4, 4, 4, 4, 0, 0, 0, 0],
	[2, 0, 1, 4, 1, 1, 0, 1, 1, 4, 1, 0, 2],
	[0, 0, 0, 4, 0, 0, 0, 0, 0, 4, 0, 0, 0],
	[0, 4, 4, 4, 0, 1, 1, 1, 0, 4, 4, 4, 0],
	[0, 4, 0, 0, 0, 1, 2, 1, 0, 0, 0, 4, 0],
	[0, 4, 0, 2, 2, 1, 0, 1, 2, 2, 0, 4, 0],
	[0, 0, 0, 2, 3, 3, 0, 3, 3, 2, 0, 0, 0],
	[1, 1, 0, 0, 3, 1, 1, 1, 3, 0, 0, 1, 1],
	[0, 0, 0, 0, 6, 1, 5, 1, 6, 0, 0, 0, 0]
]

# 第七关地图数据 - 钢铁要塞
const LEVEL_7_MAP = [
	[7, 0, 7, 0, 0, 0, 7, 0, 0, 0, 7, 0, 7],
	[0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
	[0, 2, 2, 2, 1, 2, 0, 2, 1, 2, 2, 2, 0],
	[0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0],
	[0, 2, 0, 1, 1, 1, 2, 1, 1, 1, 0, 2, 0],
	[0, 0, 0, 1, 3, 3, 3, 3, 3, 1, 0, 0, 0],
	[1, 0, 0, 2, 3, 2, 2, 2, 3, 2, 0, 0, 1],
	[0, 0, 0, 1, 3, 3, 3, 3, 3, 1, 0, 0, 0],
	[0, 2, 0, 1, 1, 1, 0, 1, 1, 1, 0, 2, 0],
	[0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0],
	[0, 2, 2, 2, 0, 2, 2, 2, 0, 2, 2, 2, 0],
	[0, 0, 0, 0, 0, 2, 1, 2, 0, 0, 0, 0, 0],
	[0, 0, 0, 0, 6, 1, 5, 1, 6, 0, 0, 0, 0]
]

# 第八关地图数据 - 交叉火力
const LEVEL_8_MAP = [
	[7, 0, 0, 7, 0, 0, 7, 0, 0, 7, 0, 0, 7],
	[0, 0, 0, 0, 0, 4, 4, 4, 0, 0, 0, 0, 0],
	[0, 1, 0, 1, 0, 4, 0, 4, 0, 1, 0, 1, 0],
	[0, 0, 2, 0, 0, 4, 0, 4, 0, 0, 2, 0, 0],
	[0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0],
	[0, 0, 0, 0, 0, 2, 2, 2, 0, 0, 0, 0, 0],
	[0, 4, 4, 4, 0, 2, 3, 2, 0, 4, 4, 4, 0],
	[0, 4, 0, 4, 0, 2, 2, 2, 0, 4, 0, 4, 0],
	[0, 4, 0, 4, 0, 0, 0, 0, 0, 4, 0, 4, 0],
	[0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0],
	[1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1],
	[1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1],
	[1, 0, 0, 0, 6, 1, 5, 1, 6, 0, 0, 0, 1]
]

# 第九关地图数据 - 水陆两栖
const LEVEL_9_MAP = [
	[7, 0, 0, 0, 7, 0, 7, 0, 7, 0, 0, 0, 7],
	[0, 3, 3, 0, 0, 0, 0, 0, 0, 0, 3, 3, 0],
	[0, 3, 0, 0, 0, 1, 0, 1, 0, 0, 0, 3, 0],
	[0, 0, 0, 3, 3, 1, 0, 1, 3, 3, 0, 0, 0],
	[2, 0, 0, 3, 0, 0, 0, 0, 0, 3, 0, 0, 2],
	[2, 1, 0, 3, 0, 2, 2, 2, 0, 3, 0, 1, 2],
	[0, 1, 0, 3, 3, 2, 2, 2, 3, 3, 0, 1, 0],
	[0, 0, 0, 0, 3, 0, 0, 0, 3, 0, 0, 0, 0],
	[0, 1, 1, 0, 3, 1, 1, 1, 3, 0, 1, 1, 0],
	[0, 1, 2, 0, 0, 0, 4, 0, 0, 0, 2, 1, 0],
	[0, 0, 2, 0, 1, 1, 4, 1, 1, 0, 2, 0, 0],
	[1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1],
	[1, 0, 0, 0, 6, 1, 5, 1, 6, 0, 0, 0, 1]
]

# 第十关地图数据 - 终极决战
const LEVEL_10_MAP = [
	[7, 0, 7, 0, 7, 0, 7, 0, 7, 0, 7, 0, 7],
	[0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0, 0, 0],
	[0, 2, 0, 2, 0, 3, 0, 3, 0, 2, 0, 2, 0],
	[0, 2, 4, 2, 0, 0, 0, 0, 0, 2, 4, 2, 0],
	[0, 0, 4, 0, 0, 1, 1, 1, 0, 0, 4, 0, 0],
	[1, 0, 0, 0, 1, 2, 2, 2, 1, 0, 0, 0, 1],
	[1, 2, 0, 2, 1, 2, 2, 2, 1, 2, 0, 2, 1],
	[1, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 1],
	[0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0],
	[0, 2, 3, 2, 0, 1, 0, 1, 0, 2, 3, 2, 0],
	[0, 2, 0, 2, 0, 1, 1, 1, 0, 2, 0, 2, 0],
	[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
	[0, 0, 0, 0, 6, 1, 5, 1, 6, 0, 0, 0, 0]
]

# 生成地图
static func generate_map(level: int) -> Node3D:
	var map_data = []
	
	# 根据关卡选择地图数据
	match level:
		1:
			map_data = LEVEL_1_MAP
		2:
			map_data = LEVEL_2_MAP
		3:
			map_data = LEVEL_3_MAP
		4:
			map_data = LEVEL_4_MAP
		5:
			map_data = LEVEL_5_MAP
		6:
			map_data = LEVEL_6_MAP
		7:
			map_data = LEVEL_7_MAP
		8:
			map_data = LEVEL_8_MAP
		9:
			map_data = LEVEL_9_MAP
		10:
			map_data = LEVEL_10_MAP
		_:
			# 默认使用第一关
			map_data = LEVEL_1_MAP
	
	# 创建地图根节点
	var map_root = Node3D.new()
	map_root.name = "Map"
	
	# 添加地面
	var ground = _create_ground()
	map_root.add_child(ground)
	
	# 添加边界墙
	_add_boundary_walls(map_root)
	
	# 根据地图数据生成元素
	_generate_map_elements(map_root, map_data)
	
	return map_root

# 创建地面
static func _create_ground() -> Node3D:
	var ground = Node3D.new()
	ground.name = "Ground"
	
	# 计算地图总尺寸
	var map_width = MAP_SIZE.x * (CELL_SIZE + 0.3)
	var map_depth = MAP_SIZE.y * (CELL_SIZE + 0.3)
	
	# 创建地面平面
	var ground_mesh = CSGBox3D.new()
	ground_mesh.size = Vector3(map_width, 0.1, map_depth)
	ground_mesh.position.y = -0.6  # 略微下沉，避免z-fighting
	
	# 设置地面材质
	var material = StandardMaterial3D.new()
	material.albedo_color = Color(0.3, 0.3, 0.3)  # 深灰色
	ground_mesh.material = material
	
	# 添加网格线
	_add_grid_lines(ground_mesh, map_width, map_depth)
	
	ground.add_child(ground_mesh)
	
	return ground

# 添加网格线
static func _add_grid_lines(parent: CSGBox3D, width: float, depth: float) -> void:
	# 水平线
	for z in range(int(MAP_SIZE.y) + 1):
		var line = CSGBox3D.new()
		line.size = Vector3(width, 0.02, 0.02)
		line.position = Vector3(0, 0.01, -depth/2 + z * CELL_SIZE)
		
		# 设置线材质
		var material = StandardMaterial3D.new()
		material.albedo_color = Color(0.2, 0.2, 0.2)  # 黑色
		line.material = material
		
		parent.add_child(line)
	
	# 垂直线
	for x in range(int(MAP_SIZE.x) + 1):
		var line = CSGBox3D.new()
		line.size = Vector3(0.02, 0.02, depth)
		line.position = Vector3(-width/2 + x * CELL_SIZE, 0.01, 0)
		
		# 设置线材质
		var material = StandardMaterial3D.new()
		material.albedo_color = Color(0.2, 0.2, 0.2)  # 黑色
		line.material = material
		
		parent.add_child(line)

# 添加边界墙
static func _add_boundary_walls(map_root: Node3D) -> void:
	var wall_height = 2.0
	var map_width = MAP_SIZE.x * CELL_SIZE
	var map_depth = MAP_SIZE.y * CELL_SIZE
	var wall_thickness = 2.0  # 墙体厚度加倍
	var wall_offset = CELL_SIZE * 0.25  # 墙体外移1/4个单元格
	
	# 创建边界墙节点
	var boundary = Node3D.new()
	boundary.name = "Boundary"
	
	# 计算调整后的墙体尺寸和位置
	var adjusted_width = map_width + wall_offset * 2  # 为了确保墙体覆盖到角落
	var adjusted_depth = map_depth + wall_offset * 2
	
	# 上墙 - 加宽确保覆盖左右边界
	var top_wall = WallGenerator.generate_wall(WallGenerator.WallType.STEEL, Vector3(adjusted_width, wall_height, wall_thickness))
	top_wall.position = Vector3(0, wall_height/2, -map_depth/2 - wall_offset - wall_thickness/2)
	boundary.add_child(top_wall)
	
	# 下墙 - 加宽确保覆盖左右边界
	var bottom_wall = WallGenerator.generate_wall(WallGenerator.WallType.STEEL, Vector3(adjusted_width, wall_height, wall_thickness))
	bottom_wall.position = Vector3(0, wall_height/2, map_depth/2 + wall_offset + wall_thickness/2)
	boundary.add_child(bottom_wall)
	
	# 左墙 - 加长确保覆盖上下边界
	var left_wall = WallGenerator.generate_wall(WallGenerator.WallType.STEEL, Vector3(wall_thickness, wall_height, adjusted_depth))
	left_wall.position = Vector3(-map_width/2 - wall_offset - wall_thickness/2, wall_height/2, 0)
	boundary.add_child(left_wall)
	
	# 右墙 - 加长确保覆盖上下边界
	var right_wall = WallGenerator.generate_wall(WallGenerator.WallType.STEEL, Vector3(wall_thickness, wall_height, adjusted_depth))
	right_wall.position = Vector3(map_width/2 + wall_offset + wall_thickness/2, wall_height/2, 0)
	boundary.add_child(right_wall)
	
	map_root.add_child(boundary)

# 根据地图数据生成元素
static func _generate_map_elements(map_root: Node3D, map_data: Array) -> void:
	# 创建墙体和道具节点
	var walls = Node3D.new()
	walls.name = "Walls"
	
	var props = Node3D.new()
	props.name = "Props"
	
	var spawns = Node3D.new()
	spawns.name = "Spawns"
	
	# 计算地图左上角坐标
	var start_x = -MAP_SIZE.x * CELL_SIZE / 2 + CELL_SIZE / 2
	var start_z = -MAP_SIZE.y * CELL_SIZE / 2 + CELL_SIZE / 2
	
	# 遍历地图数据
	for z in range(map_data.size()):
		for x in range(map_data[z].size()):
			var element_type = map_data[z][x]
			
			# 计算元素位置
			var pos_x = start_x + x * CELL_SIZE
			var pos_z = start_z + z * CELL_SIZE
			var position = Vector3(pos_x, 0, pos_z)
			
			# 根据元素类型创建对应物体
			match element_type:
				MapElement.BRICK:
					var brick = WallGenerator.generate_wall(WallGenerator.WallType.BRICK, Vector3(CELL_SIZE * 0.9, 1.5, CELL_SIZE * 0.9))
					brick.position = position
					walls.add_child(brick)
				
				MapElement.STEEL:
					var steel = WallGenerator.generate_wall(WallGenerator.WallType.STEEL, Vector3(CELL_SIZE * 0.9, 1.5, CELL_SIZE * 0.9))
					steel.position = position
					walls.add_child(steel)
				
				MapElement.WATER:
					var water = WallGenerator.generate_wall(WallGenerator.WallType.WATER, Vector3(CELL_SIZE * 0.9, 0.5, CELL_SIZE * 0.9))
					water.position = position
					props.add_child(water)
				
				MapElement.TREES:
					var trees = WallGenerator.generate_wall(WallGenerator.WallType.TREES, Vector3(CELL_SIZE * 0.9, 2.0, CELL_SIZE * 0.9))
					trees.position = position
					trees.position.y = 0.5
					props.add_child(trees)
				
				MapElement.EAGLE:
					var eagle = WallGenerator.generate_wall(WallGenerator.WallType.EAGLE, Vector3(CELL_SIZE * 0.9, 2.0, CELL_SIZE * 0.9))
					eagle.position = position
					props.add_child(eagle)
				
				MapElement.PLAYER_SPAWN:
					var spawn_marker = _create_spawn_marker(Color(0, 1, 0))  # 绿色
					spawn_marker.position = position
					spawn_marker.name = "PlayerSpawn"
					spawns.add_child(spawn_marker)
				
				MapElement.ENEMY_SPAWN:
					var spawn_marker = _create_spawn_marker(Color(1, 0, 0))  # 红色
					spawn_marker.position = position
					spawn_marker.name = "EnemySpawn" + str(spawns.get_child_count())
					spawns.add_child(spawn_marker)
	
	map_root.add_child(walls)
	map_root.add_child(props)
	map_root.add_child(spawns)

# 创建生成点标记
static func _create_spawn_marker(color: Color) -> Node3D:
	var marker = Node3D.new()
	
	# 创建视觉指示器
	var indicator = CSGCylinder3D.new()
	indicator.radius = 0.5
	indicator.height = 0.1
	indicator.position.y = 0.05
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = color
	material.emission_enabled = true
	material.emission = color
	material.emission_energy_multiplier = 0.5
	indicator.material = material
	
	marker.add_child(indicator)
	
	return marker